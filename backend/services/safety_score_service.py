import os
import json
import math
from typing import Dict, Any, Union

class SafetyScoreService:
    """
    Service to calculate the Space Debris Safety Score based on ML model outputs.
    Calculates a normalized safety score between 0 and 100 prioritizing
    collision probability, log-scaled debris density, and predicted risk level.
    """

    def __init__(self, config_path: str = None):
        """
        Initializes the service by loading configuration values.
        """
        if config_path is None:
            # Default to the same directory as this file
            config_path = os.path.join(os.path.dirname(__file__), "safety_config.json")
        
        self.config_path = config_path
        self.load_config()

    def load_config(self) -> None:
        """
        Loads parameters and weights from the config file. Falls back to defaults if loading fails.
        """
        defaults = {
            "max_density": 15081.08794766184,
            "weights": {
                "collision_probability": 0.55,
                "normalized_debris_density": 0.25,
                "risk_factor": 0.20
            },
            "risk_map": {
                "LOW": 0.1,
                "MEDIUM": 0.4,
                "HIGH": 0.7,
                "CRITICAL": 1.0
            }
        }

        try:
            if os.path.exists(self.config_path):
                with open(self.config_path, "r", encoding="utf-8") as f:
                    config = json.load(f)
                    self.max_density = float(config.get("max_density", defaults["max_density"]))
                    self.weights = config.get("weights", defaults["weights"])
                    self.risk_map = config.get("risk_map", defaults["risk_map"])
            else:
                self.max_density = defaults["max_density"]
                self.weights = defaults["weights"]
                self.risk_map = defaults["risk_map"]
        except Exception:
            # Robust fallback on any config read errors
            self.max_density = defaults["max_density"]
            self.weights = defaults["weights"]
            self.risk_map = defaults["risk_map"]

    def get_safety_status(self, score: float) -> str:
        """
        Maps the numerical safety score to a human-readable safety category.
        """
        if score >= 90.0:
            return "Excellent"
        if score >= 75.0:
            return "Safe"
        if score >= 60.0:
            return "Moderate Risk"
        if score >= 40.0:
            return "High Risk"
        if score >= 20.0:
            return "Dangerous"
        return "Critical"

    def calculate(
        self,
        risk_level: str,
        collision_probability: Union[float, int, str],
        small_debris_density: Union[float, int, str]
    ) -> Dict[str, Any]:
        """
        Calculates safety score and status based on ML outputs.
        Handles boundary cases, type coercion, and edge cases gracefully.

        :param risk_level: LOW, MEDIUM, HIGH, or CRITICAL risk classification.
        :param collision_probability: Conjunction probability (0.0 to 1.0).
        :param small_debris_density: Small debris density count per cubic km.
        :return: Dict containing original outputs along with calculated safety_score and safety_status.
        """
        # ── 1. Parse and sanitize inputs ──
        try:
            p = float(collision_probability)
            if math.isnan(p) or math.isinf(p):
                p = 0.0
            p = max(0.0, min(1.0, p))
        except (TypeError, ValueError):
            p = 0.0

        try:
            d = float(small_debris_density)
            if math.isnan(d) or math.isinf(d):
                d = 0.0
            d = max(0.0, d)
        except (TypeError, ValueError):
            d = 0.0

        if not isinstance(risk_level, str):
            risk_level = "LOW"
        risk_level_upper = risk_level.strip().upper()
        if risk_level_upper not in self.risk_map:
            # Try to map common aliases or fallback to LOW
            risk_level_upper = "LOW"

        # ── 2. Step 1: Normalize Small Debris Density ──
        # Dn = log(1 + debris_density) / log(1 + max_density)
        # Avoid math domain error with log(1 + x) for negative values by clamping d to >= 0
        log_density = math.log1p(d)
        log_max = math.log1p(self.max_density) if self.max_density > 0 else 1.0
        
        normalized_density = log_density / log_max
        normalized_density = max(0.0, min(1.0, normalized_density))

        # ── 3. Step 2: Convert Risk Level to Numerical Factor ──
        risk_factor = self.risk_map.get(risk_level_upper, 0.1)

        # ── 4. Step 3: Calculate Hazard Index ──
        w_prob = float(self.weights.get("collision_probability", 0.55))
        w_dens = float(self.weights.get("normalized_debris_density", 0.25))
        w_risk = float(self.weights.get("risk_factor", 0.20))

        hazard = (w_prob * p) + (w_dens * normalized_density) + (w_risk * risk_factor)

        # ── 5. Step 4: Calculate Final Safety Score ──
        # safety_score = 100 * ((1 - hazard) ** 2)
        # Handle cases where hazard exceeds 1.0 (though weights sum to 1.0, check for robust safety)
        safety_val = 100.0 * ((1.0 - hazard) ** 2)
        safety_score = max(0.0, min(100.0, safety_val))
        safety_score = round(safety_score, 2)

        # ── 6. Map to Safety Status ──
        safety_status = self.get_safety_status(safety_score)

        return {
            "risk_level": risk_level_upper,
            "collision_probability": p,
            "small_debris_density": d,
            "safety_score": safety_score,
            "safety_status": safety_status
        }
