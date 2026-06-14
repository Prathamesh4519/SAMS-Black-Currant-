import json
import logging
import os
import pickle
import sys
import traceback
from safety_score_service import SafetyScoreService


try:
    import joblib
except ImportError:  # pragma: no cover - pickle fallback is valid for plain pickle artifacts.
    joblib = None

logging.basicConfig(
    level=logging.INFO,
    format="[debris-inference] %(levelname)s %(message)s",
    stream=sys.stderr,
)

# Canonical feature column order as recorded in scaler.pkl['feature_columns'].
# This matches the exact training-time column order.
FEATURE_NAMES = [
    "altitude",           # 0  ← user input
    "inclination",        # 1  ← user input
    "eccentricity",       # 2  ← user input
    "mission_duration",   # 3  ← user input
    "launch_rate",        # 4    padded 0
    "debris_population",  # 5    padded 0
    "collision_frequency",# 6    padded 0
    "relative_velocity",  # 7  ← user input (optional)
    "sustainability_index",    # 8    padded 0
    "small_debris_ratio",      # 9    padded 0
    "micro_debris_density",    # 10   padded 0
    "kinetic_energy_density",  # 11   padded 0
    "fragmentation_intensity", # 12   padded 0
    "orbital_crowding_index",  # 13   padded 0
]

RISK_LABELS = {
    0: "LOW",
    1: "MEDIUM",
    2: "HIGH",
    3: "CRITICAL",
}


def _load_pickle(path):
    if not os.path.exists(path):
        raise FileNotFoundError(f"Model artifact not found: {path}")

    if joblib is not None:
        return joblib.load(path)

    with open(path, "rb") as model_file:
        return pickle.load(model_file)


def _as_2d_row(values):
    return [values]


def _first_prediction(model, features):
    output = model.predict(features)
    # Flatten numpy arrays and nested lists (CatBoost returns [[2]], RF returns [135.8])
    if hasattr(output, "tolist"):
        output = output.tolist()
    if isinstance(output, list):
        first = output[0]
        # Handle doubly-nested: [[2]] → 2
        if isinstance(first, list):
            return first[0]
        return first
    return output


def _feature_count(*estimators):
    for estimator in estimators:
        count = getattr(estimator, "n_features_in_", None)
        if isinstance(count, int) and count > 0:
            return min(count, len(FEATURE_NAMES))
    return len(FEATURE_NAMES)


def _normalize_risk(value):
    if isinstance(value, str):
        normalized = value.strip().upper()
        if normalized in {"LOW", "MEDIUM", "HIGH", "CRITICAL"}:
            return normalized
    try:
        return RISK_LABELS.get(int(value), "LOW")
    except (TypeError, ValueError):
        return "LOW"


class DebrisRiskModels:
    def __init__(self, model_dir):
        logging.info("Loading debris prediction models from %s", model_dir)
        self.risk_classifier = _load_pickle(os.path.join(model_dir, "risk_classifier.pkl"))
        self.collision_regressor = _load_pickle(os.path.join(model_dir, "collision_regressor.pkl"))
        self.density_regressor = _load_pickle(os.path.join(model_dir, "density_regressor.pkl"))
        
        # Initialize SafetyScoreService using the config in the same directory
        self.safety_service = SafetyScoreService(os.path.join(os.path.dirname(__file__), "safety_config.json"))

        # scaler.pkl is saved as a dict: {'scaler': StandardScaler, 'feature_columns': [...]}
        scaler_artifact = _load_pickle(os.path.join(model_dir, "scaler.pkl"))
        if isinstance(scaler_artifact, dict):
            self.scaler = scaler_artifact["scaler"]
            self.feature_columns = scaler_artifact.get("feature_columns", FEATURE_NAMES)
        else:
            self.scaler = scaler_artifact
            self.feature_columns = FEATURE_NAMES

        self.feature_count = _feature_count(
            self.scaler,
            self.risk_classifier,
            self.collision_regressor,
            self.density_regressor,
        )
        logging.info("Debris models loaded with %s input features", self.feature_count)
        logging.info("Feature columns: %s", self.feature_columns[:self.feature_count])

    def predict_debris_risk(self, payload):
        # Build a feature vector in the exact column order the
        # models were trained on (from self.feature_columns / scaler.pkl).
        # Initialize features with fitted means from the scaler to stay within the model's training distribution.
        if hasattr(self.scaler, "mean_") and len(self.scaler.mean_) >= self.feature_count:
            raw = list(self.scaler.mean_)[:self.feature_count]
        else:
            raw = [0.0] * self.feature_count
            
        col = self.feature_columns  # canonical column order from scaler.pkl

        def _set(name, value):
            try:
                idx = col.index(name)
                if idx < len(raw):
                    raw[idx] = float(value)
            except ValueError:
                pass  # column not in this model's feature set

        _set("altitude",         payload["altitude"])
        _set("inclination",      payload["inclination"])
        _set("eccentricity",     payload["eccentricity"])
        _set("mission_duration", payload["mission_duration"])
        
        # relative_velocity is optional. Use input if provided and non-zero, otherwise keep training mean
        val_rv = payload.get("relative_velocity")
        if val_rv is not None and float(val_rv) != 0:
            _set("relative_velocity", val_rv)

        # Each model pkl is a full sklearn Pipeline with its own scaler —
        # pass RAW features directly; the pipeline handles scaling internally.
        raw_features = _as_2d_row(raw)

        risk_level = _normalize_risk(_first_prediction(self.risk_classifier, raw_features))
        collision_probability = float(_first_prediction(self.collision_regressor, raw_features))
        small_debris_density = float(_first_prediction(self.density_regressor, raw_features))

        p_clamped = max(0.0, min(1.0, collision_probability))
        d_clamped = max(0.0, small_debris_density)

        # Calculate safety assessment
        safety_assessment = self.safety_service.calculate(
            risk_level=risk_level,
            collision_probability=p_clamped,
            small_debris_density=d_clamped
        )

        return {
            "risk_level": risk_level,
            "collision_probability": p_clamped,
            "small_debris_density": d_clamped,
            "safety_score": safety_assessment["safety_score"],
            "safety_status": safety_assessment["safety_status"]
        }


def main():
    model_dir = os.environ.get(
        "DEBRIS_MODEL_DIR",
        os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "models")),
    )

    try:
        models = DebrisRiskModels(model_dir)
    except Exception as exc:
        logging.exception("Failed to load debris models")
        print(json.dumps({"type": "startup_error", "error": str(exc)}), flush=True)
        return 1

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue

        try:
            message = json.loads(line)
            request_id = message.get("id")
            prediction = models.predict_debris_risk(message.get("payload", {}))
            print(json.dumps({"id": request_id, "ok": True, "result": prediction}), flush=True)
        except Exception as exc:
            logging.error("Prediction failed: %s", traceback.format_exc())
            print(json.dumps({"id": message.get("id"), "ok": False, "error": str(exc)}), flush=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
