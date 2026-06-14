/**
 * debrisAssessment.test.js
 *
 * Unit tests for the existing debrisAssessment.js service module.
 * Tests all exported functions: normalizeRiskLevel, getCollisionStatus,
 * calculateRiskScore, and assessCollision.
 *
 * Run: node --experimental-vm-modules node_modules/.bin/jest tests/debrisAssessment.test.js
 */

import {
  normalizeRiskLevel,
  getCollisionStatus,
  calculateRiskScore,
  assessCollision,
} from '../services/debrisAssessment.js';

// ─── normalizeRiskLevel ───────────────────────────────────────────────────────

describe('normalizeRiskLevel', () => {
  test('returns "LOW" for string "low"', () => {
    expect(normalizeRiskLevel('low')).toBe('LOW');
  });

  test('returns "MEDIUM" for string "MEDIUM"', () => {
    expect(normalizeRiskLevel('MEDIUM')).toBe('MEDIUM');
  });

  test('returns "HIGH" for string "  High  " (with spaces)', () => {
    expect(normalizeRiskLevel('  High  ')).toBe('HIGH');
  });

  test('returns "CRITICAL" for string "critical"', () => {
    expect(normalizeRiskLevel('critical')).toBe('CRITICAL');
  });

  test('returns "LOW" for unknown string', () => {
    expect(normalizeRiskLevel('UNKNOWN')).toBe('LOW');
  });

  test('returns "LOW" for numeric 0', () => {
    expect(normalizeRiskLevel(0)).toBe('LOW');
  });

  test('returns "MEDIUM" for numeric 1', () => {
    expect(normalizeRiskLevel(1)).toBe('MEDIUM');
  });

  test('returns "HIGH" for numeric 2', () => {
    expect(normalizeRiskLevel(2)).toBe('HIGH');
  });

  test('returns "CRITICAL" for numeric 3', () => {
    expect(normalizeRiskLevel(3)).toBe('CRITICAL');
  });

  test('returns "CRITICAL" for numeric 10 (above threshold)', () => {
    expect(normalizeRiskLevel(10)).toBe('CRITICAL');
  });

  test('returns "LOW" for null', () => {
    expect(normalizeRiskLevel(null)).toBe('LOW');
  });

  test('returns "LOW" for undefined', () => {
    expect(normalizeRiskLevel(undefined)).toBe('LOW');
  });
});

// ─── getCollisionStatus ───────────────────────────────────────────────────────

describe('getCollisionStatus', () => {
  test('LOW → SAFE', () => {
    expect(getCollisionStatus('LOW')).toBe('SAFE');
  });

  test('MEDIUM → MONITOR', () => {
    expect(getCollisionStatus('MEDIUM')).toBe('MONITOR');
  });

  test('HIGH → WARNING', () => {
    expect(getCollisionStatus('HIGH')).toBe('WARNING');
  });

  test('CRITICAL → IMMEDIATE_ACTION_REQUIRED', () => {
    expect(getCollisionStatus('CRITICAL')).toBe('IMMEDIATE_ACTION_REQUIRED');
  });

  test('normalises string before lookup ("high" → WARNING)', () => {
    expect(getCollisionStatus('high')).toBe('WARNING');
  });

  test('numeric 2 → WARNING', () => {
    expect(getCollisionStatus(2)).toBe('WARNING');
  });
});

// ─── calculateRiskScore ───────────────────────────────────────────────────────

describe('calculateRiskScore', () => {
  test('LOW risk, zero probability/density → score is 0 (fully safe)', () => {
    const score = calculateRiskScore({ risk_level: 'LOW', collision_probability: 0, small_debris_density: 0 });
    expect(score).toBe(0); // 100 - 100 = 0
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  test('CRITICAL risk, high probability → score near 100', () => {
    const score = calculateRiskScore({ risk_level: 'CRITICAL', collision_probability: 0.1, small_debris_density: 200 });
    expect(score).toBeGreaterThan(70);
    expect(score).toBeLessThanOrEqual(100);
  });

  test('score is always an integer', () => {
    const score = calculateRiskScore({ risk_level: 'HIGH', collision_probability: 0.032, small_debris_density: 135.8 });
    expect(Number.isInteger(score)).toBe(true);
  });

  test('score is always within 0–100', () => {
    const extremes = [
      { risk_level: 'CRITICAL', collision_probability: 1.0, small_debris_density: 1000 },
      { risk_level: 'LOW', collision_probability: 0, small_debris_density: 0 },
    ];
    for (const input of extremes) {
      const score = calculateRiskScore(input);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });

  test('high density increases score relative to low density at same risk', () => {
    const low = calculateRiskScore({ risk_level: 'MEDIUM', collision_probability: 0.01, small_debris_density: 10 });
    const high = calculateRiskScore({ risk_level: 'MEDIUM', collision_probability: 0.01, small_debris_density: 400 });
    expect(high).toBeGreaterThan(low);
  });
});

// ─── assessCollision ─────────────────────────────────────────────────────────

describe('assessCollision', () => {
  const samplePrediction = {
    risk_level: 'HIGH',
    collision_probability: 0.032,
    small_debris_density: 135.8,
  };

  test('returns all expected fields', () => {
    const result = assessCollision(samplePrediction);
    expect(result).toHaveProperty('risk_level');
    expect(result).toHaveProperty('risk_score');
    expect(result).toHaveProperty('safety_score');
    expect(result).toHaveProperty('collision_probability');
    expect(result).toHaveProperty('small_debris_density');
    expect(result).toHaveProperty('collision_status');
  });

  test('normalises risk_level correctly', () => {
    const result = assessCollision({ ...samplePrediction, risk_level: 'high' });
    expect(result.risk_level).toBe('HIGH');
  });

  test('collision_status is WARNING for HIGH risk', () => {
    const result = assessCollision(samplePrediction);
    expect(result.collision_status).toBe('WARNING');
  });

  test('collision_probability is a number', () => {
    const result = assessCollision(samplePrediction);
    expect(typeof result.collision_probability).toBe('number');
  });

  test('small_debris_density is a number', () => {
    const result = assessCollision(samplePrediction);
    expect(typeof result.small_debris_density).toBe('number');
  });

  test('risk_score is an integer between 0 and 100', () => {
    const result = assessCollision(samplePrediction);
    expect(Number.isInteger(result.risk_score)).toBe(true);
    expect(result.risk_score).toBeGreaterThanOrEqual(0);
    expect(result.risk_score).toBeLessThanOrEqual(100);
  });

  test('LOW risk produces SAFE status and low score', () => {
    const result = assessCollision({ risk_level: 'LOW', collision_probability: 0.0001, small_debris_density: 5 });
    expect(result.collision_status).toBe('SAFE');
    expect(result.risk_score).toBeLessThan(40);
  });

  test('CRITICAL risk produces IMMEDIATE_ACTION_REQUIRED status', () => {
    const result = assessCollision({ risk_level: 'CRITICAL', collision_probability: 0.08, small_debris_density: 300 });
    expect(result.collision_status).toBe('IMMEDIATE_ACTION_REQUIRED');
  });

  test('handles string numbers for probability and density', () => {
    const result = assessCollision({ risk_level: 'MEDIUM', collision_probability: '0.015', small_debris_density: '80' });
    expect(result.collision_probability).toBeCloseTo(0.015);
    expect(result.small_debris_density).toBeCloseTo(80);
  });
});
