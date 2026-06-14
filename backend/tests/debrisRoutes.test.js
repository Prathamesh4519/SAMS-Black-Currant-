/**
 * debrisRoutes.test.js
 *
 * Integration tests for POST /api/debris/predict and GET /api/debris/status.
 * Uses mock implementations for the inference service so the Python worker
 * does not need to be running for tests to pass.
 *
 * Run: node --experimental-vm-modules node_modules/.bin/jest tests/debrisRoutes.test.js
 */

import express from 'express';
import request from 'supertest';
import { jest } from '@jest/globals';

// ─── Mock the inference service before importing the router ──────────────────
// This prevents the Python worker from actually spawning during tests.

const mockPredictDebrisRisk = jest.fn();
const mockIsWorkerReady = jest.fn(() => true);

jest.unstable_mockModule('../services/debrisInferenceService.js', () => ({
  predictDebrisRisk: mockPredictDebrisRisk,
  isWorkerReady: mockIsWorkerReady,
}));

// Dynamic import so the mock above takes effect first
const { default: debrisRouter } = await import('../routes/debrisRoutes.js');

// ─── Test app setup ───────────────────────────────────────────────────────────

const app = express();
app.use(express.json());
app.use('/api/debris', debrisRouter);

// ─── Sample data ──────────────────────────────────────────────────────────────

const VALID_BODY = {
  altitude: 550,
  inclination: 97.6,
  eccentricity: 0.001,
  mission_duration: 5,
};

const MOCK_PREDICTION = {
  risk_level: 'HIGH',
  collision_probability: 0.032,
  small_debris_density: 135.8,
};

// ─── POST /api/debris/predict ─────────────────────────────────────────────────

describe('POST /api/debris/predict', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsWorkerReady.mockReturnValue(true);
    mockPredictDebrisRisk.mockResolvedValue(MOCK_PREDICTION);
  });

  // ── Happy path ──

  test('returns 200 with valid input', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(res.status).toBe(200);
  });

  test('response contains all required fields', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(res.body).toHaveProperty('risk_level');
    expect(res.body).toHaveProperty('collision_probability');
    expect(res.body).toHaveProperty('small_debris_density');
    expect(res.body).toHaveProperty('collision_status');
    expect(res.body).toHaveProperty('risk_score');
    expect(res.body).toHaveProperty('inference_time_ms');
    expect(res.body).toHaveProperty('input');
  });

  test('risk_level is HIGH for mocked response', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(res.body.risk_level).toBe('HIGH');
  });

  test('collision_status is WARNING for HIGH risk', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(res.body.collision_status).toBe('WARNING');
  });

  test('risk_score is a number between 0 and 100', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(typeof res.body.risk_score).toBe('number');
    expect(res.body.risk_score).toBeGreaterThanOrEqual(0);
    expect(res.body.risk_score).toBeLessThanOrEqual(100);
  });

  test('includes relative_velocity in payload when provided', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send({ ...VALID_BODY, relative_velocity: 7.6 });

    expect(res.status).toBe(200);
    expect(res.body.input.relative_velocity).toBeCloseTo(7.6);
    expect(mockPredictDebrisRisk).toHaveBeenCalledWith(
      expect.objectContaining({ relative_velocity: 7.6 })
    );
  });

  test('defaults relative_velocity to 0 when not provided', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(res.body.input.relative_velocity).toBe(0);
  });

  test('input is echoed back in response', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send(VALID_BODY);

    expect(res.body.input.altitude).toBe(550);
    expect(res.body.input.inclination).toBeCloseTo(97.6);
    expect(res.body.input.eccentricity).toBeCloseTo(0.001);
    expect(res.body.input.mission_duration).toBe(5);
  });

  // ── Validation errors ──

  test('returns 400 when altitude is missing', async () => {
    const { altitude, ...body } = VALID_BODY;
    const res = await request(app).post('/api/debris/predict').send(body);
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('returns 400 when inclination is missing', async () => {
    const { inclination, ...body } = VALID_BODY;
    const res = await request(app).post('/api/debris/predict').send(body);
    expect(res.status).toBe(400);
  });

  test('returns 400 when eccentricity is missing', async () => {
    const { eccentricity, ...body } = VALID_BODY;
    const res = await request(app).post('/api/debris/predict').send(body);
    expect(res.status).toBe(400);
  });

  test('returns 400 when mission_duration is missing', async () => {
    const { mission_duration, ...body } = VALID_BODY;
    const res = await request(app).post('/api/debris/predict').send(body);
    expect(res.status).toBe(400);
  });

  test('returns 400 when altitude is not a number', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send({ ...VALID_BODY, altitude: 'not-a-number' });
    expect(res.status).toBe(400);
  });

  test('returns 400 when altitude is out of valid range', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send({ ...VALID_BODY, altitude: 200000 });
    expect(res.status).toBe(400);
  });

  test('returns 400 when eccentricity > 1', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send({ ...VALID_BODY, eccentricity: 1.5 });
    expect(res.status).toBe(400);
  });

  test('returns 400 when inclination > 180', async () => {
    const res = await request(app)
      .post('/api/debris/predict')
      .send({ ...VALID_BODY, inclination: 200 });
    expect(res.status).toBe(400);
  });

  test('validation error response contains details array', async () => {
    const { altitude, ...body } = VALID_BODY;
    const res = await request(app).post('/api/debris/predict').send(body);
    expect(res.body).toHaveProperty('details');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  // ── Worker state errors ──

  test('returns 503 when worker is not ready', async () => {
    mockIsWorkerReady.mockReturnValue(false);
    const res = await request(app).post('/api/debris/predict').send(VALID_BODY);
    expect(res.status).toBe(503);
    expect(res.body).toHaveProperty('retryAfterMs');
  });

  // ── Inference errors ──

  test('returns 500 when inference throws an error', async () => {
    mockPredictDebrisRisk.mockRejectedValue(new Error('Model crashed'));
    const res = await request(app).post('/api/debris/predict').send(VALID_BODY);
    expect(res.status).toBe(500);
    expect(res.body.error).toContain('Model crashed');
  });

  // ── CRITICAL risk path ──

  test('collision_status is IMMEDIATE_ACTION_REQUIRED for CRITICAL risk', async () => {
    mockPredictDebrisRisk.mockResolvedValue({
      risk_level: 'CRITICAL',
      collision_probability: 0.09,
      small_debris_density: 320,
    });

    const res = await request(app).post('/api/debris/predict').send(VALID_BODY);
    expect(res.body.risk_level).toBe('CRITICAL');
    expect(res.body.collision_status).toBe('IMMEDIATE_ACTION_REQUIRED');
  });

  // ── LOW risk path ──

  test('collision_status is SAFE for LOW risk', async () => {
    mockPredictDebrisRisk.mockResolvedValue({
      risk_level: 'LOW',
      collision_probability: 0.0005,
      small_debris_density: 12,
    });

    const res = await request(app).post('/api/debris/predict').send(VALID_BODY);
    expect(res.body.risk_level).toBe('LOW');
    expect(res.body.collision_status).toBe('SAFE');
  });
});

// ─── GET /api/debris/status ───────────────────────────────────────────────────

describe('GET /api/debris/status', () => {
  test('returns 200 when worker is ready', async () => {
    mockIsWorkerReady.mockReturnValue(true);
    const res = await request(app).get('/api/debris/status');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
  });

  test('returns 503 when worker is not ready', async () => {
    mockIsWorkerReady.mockReturnValue(false);
    const res = await request(app).get('/api/debris/status');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('loading');
  });

  test('response has a message field', async () => {
    mockIsWorkerReady.mockReturnValue(true);
    const res = await request(app).get('/api/debris/status');
    expect(res.body).toHaveProperty('message');
    expect(typeof res.body.message).toBe('string');
  });
});
