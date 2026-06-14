/**
 * debrisRoutes.js
 *
 * Dedicated Express router for Space Debris Intelligence endpoints.
 * Mounted at /api/debris in server.js.
 *
 * Endpoints:
 *   POST /api/debris/predict   — run ML inference + collision assessment
 *   GET  /api/debris/status    — health-check for the Python worker
 */

import express from 'express';
import { predictDebrisRisk, isWorkerReady } from '../services/debrisInferenceService.js';
import { assessCollision } from '../services/debrisAssessment.js';

const router = express.Router();

// ─── Input validation ─────────────────────────────────────────────────────────

const REQUIRED_FIELDS = ['altitude', 'inclination', 'eccentricity', 'mission_duration'];

function validateInput(body) {
  const errors = [];

  for (const field of REQUIRED_FIELDS) {
    if (body[field] === undefined || body[field] === null || body[field] === '') {
      errors.push(`Missing required field: ${field}`);
      continue;
    }
    const value = Number(body[field]);
    if (isNaN(value)) {
      errors.push(`Field "${field}" must be a number, got: ${body[field]}`);
    }
  }

  // Optional field validation
  if (body.relative_velocity !== undefined && body.relative_velocity !== null && body.relative_velocity !== '') {
    const rv = Number(body.relative_velocity);
    if (isNaN(rv)) {
      errors.push(`Field "relative_velocity" must be a number if provided`);
    }
  }

  // Range sanity checks (soft warnings, not rejections)
  const alt = Number(body.altitude);
  if (!isNaN(alt) && (alt < 0 || alt > 100000)) {
    errors.push(`Altitude must be between 0 and 100,000 km`);
  }

  const inc = Number(body.inclination);
  if (!isNaN(inc) && (inc < 0 || inc > 180)) {
    errors.push(`Inclination must be between 0° and 180°`);
  }

  const ecc = Number(body.eccentricity);
  if (!isNaN(ecc) && (ecc < 0 || ecc > 1)) {
    errors.push(`Eccentricity must be between 0 and 1`);
  }

  return errors;
}

// ─── POST /api/debris/predict ─────────────────────────────────────────────────

/**
 * @route   POST /api/debris/predict
 * @desc    Run Space Debris Intelligence prediction using ML models
 * @access  Public
 *
 * Body:
 *   altitude          {number}  — orbit altitude in km
 *   inclination       {number}  — orbit inclination in degrees
 *   eccentricity      {number}  — orbit eccentricity (0-1)
 *   mission_duration  {number}  — mission duration in years
 *   relative_velocity {number?} — relative velocity in km/s (optional)
 *
 * Response:
 *   risk_level           {string}  — LOW | MEDIUM | HIGH | CRITICAL
 *   collision_probability {number} — 0.0 to 1.0
 *   small_debris_density  {number} — debris count per cubic km
 *   collision_status      {string} — SAFE | MONITOR | WARNING | IMMEDIATE_ACTION_REQUIRED
 *   risk_score            {number} — 0 to 100 composite score
 */
router.post('/predict', async (req, res) => {
  const startTime = Date.now();

  // ── 1. Validate input ──
  const validationErrors = validateInput(req.body);
  if (validationErrors.length > 0) {
    console.warn('[debris-routes] Validation failed:', validationErrors);
    return res.status(400).json({
      error: 'Invalid input parameters',
      details: validationErrors
    });
  }

  // ── 2. Build payload ──
  const payload = {
    altitude:          Number(req.body.altitude),
    inclination:       Number(req.body.inclination),
    eccentricity:      Number(req.body.eccentricity),
    mission_duration:  Number(req.body.mission_duration),
    relative_velocity: req.body.relative_velocity !== undefined && req.body.relative_velocity !== ''
      ? Number(req.body.relative_velocity)
      : 0,
  };

  console.log(`[debris-routes] Prediction request: alt=${payload.altitude} inc=${payload.inclination} ecc=${payload.eccentricity} dur=${payload.mission_duration} rv=${payload.relative_velocity}`);

  // ── 3. Check worker is ready ──
  if (!isWorkerReady()) {
    console.error('[debris-routes] Worker not ready — models may still be loading');
    return res.status(503).json({
      error: 'Debris inference service is not ready. Models may still be loading. Please retry in a few seconds.',
      retryAfterMs: 5000
    });
  }

  // ── 4. Run ML inference ──
  let prediction;
  try {
    prediction = await predictDebrisRisk(payload);
  } catch (err) {
    console.error('[debris-routes] Inference failed:', err.message);
    return res.status(500).json({
      error: 'Inference failed: ' + err.message
    });
  }

  // ── 5. Run collision assessment using existing JS engine ──
  let assessment;
  try {
    assessment = assessCollision(prediction);
  } catch (err) {
    console.error('[debris-routes] Assessment failed:', err.message);
    return res.status(500).json({
      error: 'Collision assessment failed: ' + err.message
    });
  }

  // ── 6. Build final response ──
  const response = {
    risk_level:            assessment.risk_level,
    collision_probability: assessment.collision_probability,
    small_debris_density:  assessment.small_debris_density,
    collision_status:      assessment.collision_status,
    risk_score:            assessment.risk_score,
    safety_score:          assessment.safety_score,
    safety_status:         assessment.safety_status,
    inference_time_ms:     Date.now() - startTime,
    input: payload
  };

  console.log(`[debris-routes] Prediction complete in ${response.inference_time_ms}ms: risk=${response.risk_level} status=${response.collision_status} safety_score=${response.safety_score}`);

  res.json(response);
});

// ─── GET /api/debris/status ───────────────────────────────────────────────────

/**
 * @route   GET /api/debris/status
 * @desc    Health-check for the Python debris inference worker
 * @access  Public
 */
router.get('/status', (req, res) => {
  const ready = isWorkerReady();
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'loading',
    message: ready
      ? 'Debris inference worker is online and ready'
      : 'Debris inference worker is starting up. Large models may take 30-60 seconds to load.'
  });
});

export default router;
