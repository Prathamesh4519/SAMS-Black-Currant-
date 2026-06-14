const RISK_LEVELS = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

export function normalizeRiskLevel(value) {
  if (typeof value === 'string') {
    const normalized = value.trim().toUpperCase();
    if (RISK_LEVELS.has(normalized)) return normalized;
  }

  if (typeof value === 'number') {
    if (value >= 3) return 'CRITICAL';
    if (value >= 2) return 'HIGH';
    if (value >= 1) return 'MEDIUM';
  }

  return 'LOW';
}

export function getCollisionStatus(riskLevel) {
  const level = normalizeRiskLevel(riskLevel);
  const statusByRisk = {
    LOW: 'SAFE',
    MEDIUM: 'MONITOR',
    HIGH: 'WARNING',
    CRITICAL: 'IMMEDIATE_ACTION_REQUIRED'
  };

  return statusByRisk[level];
}

export function getRiskLevelFromMetrics(probability, density) {
  const p = Number(probability);
  const d = Number(density);
  
  // Orbital safety risk level classification rules:
  // - CRITICAL: Conjunction probability >= 5% (0.05) OR density >= 200 obj/km3
  // - HIGH: Conjunction probability >= 1% (0.01) OR density >= 100 obj/km3
  // - MEDIUM: Conjunction probability >= 0.1% (0.001) OR density >= 30 obj/km3
  // - LOW: below those thresholds
  if (p >= 0.05 || d >= 200) return 'CRITICAL';
  if (p >= 0.01 || d >= 100) return 'HIGH';
  if (p >= 0.001 || d >= 30) return 'MEDIUM';
  return 'LOW';
}

export function calculateSafetyScore({ risk_level, collision_probability, small_debris_density }) {
  const level = normalizeRiskLevel(risk_level);
  const p = Number(collision_probability);
  const d = Number(small_debris_density);

  // 1. Probability Penalty (up to 45 points)
  // Scaled logarithmically: 1e-6 (no penalty) to 0.1 (45 points penalty)
  let probPenalty = 0;
  if (p > 1e-6) {
    const logP = Math.log10(p);
    // logP ranges from -6 to -1. Map this range to 0 - 45 penalty points:
    // (-6 + 6) * 9 = 0
    // (-1 + 6) * 9 = 45
    probPenalty = Math.min(45, Math.max(0, (logP + 6) * 9));
  } else if (p > 0) {
    // Linear fallback for extremely small non-zero probabilities
    probPenalty = Math.min(5, p * 1e6 * 5);
  }

  // 2. Density Penalty (up to 35 points)
  // Max expected density is 300+ obj/km3. Density <= 10 gets 0 penalty.
  // Density >= 300 gets 35 points penalty.
  let densPenalty = 0;
  if (d > 10) {
    densPenalty = Math.min(35, (d - 10) * (35 / 290));
  }

  // 3. Risk Level Penalty (up to 20 points)
  const levelPenalty = {
    LOW: 0,
    MEDIUM: 5,
    HIGH: 12,
    CRITICAL: 20
  }[level] || 0;

  const totalPenalty = probPenalty + densPenalty + levelPenalty;
  const safetyScore = Math.max(0, Math.min(100, Math.round(100 - totalPenalty)));
  
  return safetyScore;
}

export function calculateRiskScore({ risk_level, collision_probability, small_debris_density }) {
  const safety = calculateSafetyScore({ risk_level, collision_probability, small_debris_density });
  return 100 - safety;
}

export function assessCollision(prediction) {
  const raw_risk_level = normalizeRiskLevel(prediction.risk_level);
  const collision_probability = Number(prediction.collision_probability);
  const small_debris_density = Number(prediction.small_debris_density);

  // Determine risk level dynamically based on metrics to override out-of-distribution classifier states
  const risk_level = getRiskLevelFromMetrics(collision_probability, small_debris_density);
  
  // Use prediction.safety_score if provided by Python engine, otherwise calculate using old logic
  const safety_score = prediction.safety_score !== undefined
    ? Number(prediction.safety_score)
    : calculateSafetyScore({ risk_level, collision_probability, small_debris_density });
    
  const risk_score = 100 - safety_score;

  return {
    risk_level,
    risk_score,
    safety_score,
    collision_probability,
    small_debris_density,
    collision_status: getCollisionStatus(risk_level),
    safety_status: prediction.safety_status
  };
}
