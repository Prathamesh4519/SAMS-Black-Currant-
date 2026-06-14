import express from 'express';
import { ConjunctionEvent } from '../models/ConjunctionEvent.js';
import { ManeuverOption } from '../models/ManeuverOption.js';
import { OperatorDecision } from '../models/OperatorDecision.js';
import { LearningEvent } from '../models/LearningEvent.js';
import { ReplanningResult } from '../models/ReplanningResult.js';
import { Satellite } from '../models/Satellite.js';
import { ScheduleTask } from '../models/ScheduleTask.js';
import { CortexEvent } from '../models/CortexEvent.js';
import { scheduleTasks } from '../scheduler.js';

const router = express.Router();

// In-memory state for active loop cycle and learning agent weights
let currentLoopCycle = 3;
let agentWeights = {
  fuelConservative: 0.35,
  riskAverse: 0.40,
  missionFirst: 0.25
};

// Global active conjunction tracker
let activeConjunctionId = null;

// Helpers
function checkDeorbitReserve(fuel_remaining, burn_cost, required_reserve) {
  const fuel_after = fuel_remaining - burn_cost;
  if (fuel_after < required_reserve) {
    return { status: 'BLOCKED', violation: required_reserve - fuel_after };
  }
  if (fuel_after < required_reserve * 1.2) {
    return { status: 'WARNING', margin: fuel_after - required_reserve };
  }
  return { status: 'SAFE', margin: fuel_after - required_reserve };
}

function calculateThreatScore(pc, miss_distance, relative_velocity, data_confidence, tca_minutes) {
  // Normalize parameters to 0-1
  const normalized_pc = pc >= 0.0001 ? 1.0 : (pc >= 0.00001 ? 0.6 : 0.2);
  const normalized_miss_inverse = Math.max(0, Math.min(1, (1000 - miss_distance) / 1000));
  const normalized_vel = Math.max(0, Math.min(1, relative_velocity / 15));
  const confidence_factor = 1 - data_confidence;
  const normalized_tca_urgency = Math.max(0, Math.min(1, 1 - (tca_minutes / 180)));

  const score = (0.35 * normalized_pc) +
                (0.25 * normalized_miss_inverse) +
                (0.20 * normalized_vel) +
                (0.10 * confidence_factor) +
                (0.10 * normalized_tca_urgency);
  
  // Scale to 0-100
  return Math.round(score * 100);
}

// GET /api/cortex/status
router.get('/status', async (req, res) => {
  try {
    if (!activeConjunctionId) {
      const anyActive = await ConjunctionEvent.findOne({ status: 'active' });
      if (anyActive) {
        activeConjunctionId = anyActive._id;
      }
    }
    const activeConj = activeConjunctionId ? await ConjunctionEvent.findById(activeConjunctionId) : null;
    let status = 'STANDBY';
    let activeSatName = 'Sentinel-2A';
    let fuelRemaining = 48;
    let deorbitReserve = 'SAFE';

    if (activeConj) {
      if (activeConj.status === 'active') {
        status = 'ACTIVE';
      } else if (activeConj.status === 'executing') {
        status = 'EXECUTING';
      } else if (activeConj.status === 'replanning') {
        status = 'REPLANNING';
      } else if (activeConj.status === 'mitigated' || activeConj.status === 'resolved') {
        status = 'STANDBY';
      }
      activeSatName = activeConj.satellite_name;
      const sat = await Satellite.findOne({ satelliteId: activeConj.satellite_id });
      if (sat) {
        fuelRemaining = sat.fuel_budget;
        const reserveCheck = checkDeorbitReserve(fuelRemaining, 0, 18);
        deorbitReserve = reserveCheck.status;
      }
    }

    res.json({
      status,
      activeSatellite: activeSatName,
      missionHealth: 94,
      fuelRemaining,
      deorbitReserve,
      loopCycle: `Cycle #${currentLoopCycle}`,
      activeConjunctionId
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/conjunction/active
router.get('/conjunction/active', async (req, res) => {
  try {
    if (!activeConjunctionId) {
      const anyActive = await ConjunctionEvent.findOne({ status: 'active' });
      if (anyActive) {
        activeConjunctionId = anyActive._id;
        return res.json(anyActive);
      }
      return res.json(null);
    }
    const activeConj = await ConjunctionEvent.findById(activeConjunctionId);
    res.json(activeConj);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/cortex/conjunction/create-custom
router.post('/conjunction/create-custom', async (req, res) => {
  try {
    const {
      satellite_id,
      satellite_name,
      threat_object_name,
      threat_object_type,
      est_mass,
      distance_km,
      probability,
      relative_velocity,
      risk_level
    } = req.body;

    // Clean up existing conjunctions and options to prevent overflow
    await ConjunctionEvent.deleteMany({});
    await CortexEvent.deleteMany({});
    await ManeuverOption.deleteMany({});
    await OperatorDecision.deleteMany({});
    await ReplanningResult.deleteMany({});

    // Reset target satellite risk status and keep its fuel budget
    await Satellite.findOneAndUpdate({ satelliteId: satellite_id }, { risk_status: 'critical' });

    const closestApproach = new Date(Date.now() + 37 * 60000).toISOString();
    const classificationScore = calculateThreatScore(probability || 0.000222, distance_km * 1000, relative_velocity || 13.8, 0.91, 37);

    const activeConj = await ConjunctionEvent.create({
      satellite_id,
      satellite_name,
      threat_object_id: 'debris-custom',
      threat_object_name: threat_object_name || 'Space Debris',
      threat_object_type: threat_object_type || 'Space Debris',
      data_source: 'CelesTrak',
      tracking_sources: ['Space-Track', 'CelesTrak', 'CDM Feed', 'Internal Simulator'],
      cdm_id: `CDM-2026-08492`,
      tle_age_hours: 2.4,
      data_confidence: 91,
      last_updated_minutes_ago: 14,
      confidence_status: 'GREEN',
      time_to_closest_approach_minutes: 37,
      closest_approach_time: closestApproach,
      miss_distance_meters: distance_km * 1000,
      collision_probability_ratio: `1 in ${Math.round(1 / (probability || 0.000222)).toLocaleString()}`,
      collision_probability_decimal: probability || 0.000222,
      relative_velocity_kms: relative_velocity || 13.8,
      object_uncertainty: 'Low',
      normalized_collision_probability: 1.0,
      normalized_miss_distance_inverse: 0.88,
      normalized_relative_velocity: 0.92,
      normalized_tca_urgency: 0.79,
      classification_score: classificationScore,
      threat_level: risk_level || 'HIGH',
      status: 'active',
      loop_cycle: currentLoopCycle
    });

    // Create CortexEvent to sync alarms list
    await CortexEvent.create({
      _id: activeConj._id,
      threatLevel: risk_level?.toLowerCase() === 'critical' ? 'critical' : 'medium',
      collisionProbability: probability || 0.000222,
      maneuverDecision: 'Engage Committee Recommendation',
      deltaV: 0.08,
      fuelConsumption: 4.0,
      affectedTasks: ["Flood Monitoring Scan"],
      status: 'active',
      satellite_a: satellite_id,
      satellite_b: 'debris-custom',
      satellite_id: satellite_id,
      satellite_name: satellite_name,
      threat_object_id: 'debris-custom',
      threat_object_name: threat_object_name || 'Space Debris',
      closest_approach_time: closestApproach,
      timeOffsetSeconds: 37 * 60,
      distance_km: distance_km,
      probability: probability || 0.000222,
      urgency: risk_level?.toLowerCase() === 'critical' ? 'critical' : 'medium'
    });

    // Create Maneuver Options
    const sat = await Satellite.findOne({ satelliteId: satellite_id });
    const fuelRemaining = sat ? sat.fuel_budget : 48;

    const options = [
      {
        conjunction_id: activeConj._id,
        option_code: 'OP-A',
        name: 'Along-Track Burn',
        maneuver_type: 'Prograde/Retrograde',
        purpose: 'Fuel Optimized Avoidance',
        good_for: 'Minimal fuel burn, longer horizon',
        delta_v_ms: 0.05,
        fuel_cost_kg: 1.0,
        fuel_label: 'Very Low',
        safety_score: 91,
        new_miss_distance_km: 2.8,
        mission_delay_minutes: 25,
        tasks_lost: 2,
        tasks_affected: 2,
        battery_impact_percent: 12,
        ground_station_dependency: 'Bengaluru / Hyderabad',
        risk_after_maneuver: 'LOW',
        deorbit_reserve_status: (fuelRemaining - 1.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, fuelRemaining - 1.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: fuelRemaining - 1.0 - 18.0,
        blocked: (fuelRemaining - 1.0 < 18.0),
        blocked_reason: (fuelRemaining - 1.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (fuelRemaining - 1.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      },
      {
        conjunction_id: activeConj._id,
        option_code: 'OP-B',
        name: 'Radial Burn',
        maneuver_type: 'Radial In/Out',
        purpose: 'Judge Recommended / Fast Response',
        good_for: 'Preserving key scheduling tasks',
        delta_v_ms: 0.08,
        fuel_cost_kg: 4.0,
        fuel_label: 'Low',
        safety_score: 94,
        new_miss_distance_km: 3.4,
        mission_delay_minutes: 18,
        tasks_lost: 1,
        tasks_affected: 1,
        battery_impact_percent: 18,
        ground_station_dependency: 'Hyderabad',
        risk_after_maneuver: 'LOW',
        deorbit_reserve_status: (fuelRemaining - 4.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, fuelRemaining - 4.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: fuelRemaining - 4.0 - 18.0,
        blocked: (fuelRemaining - 4.0 < 18.0),
        blocked_reason: (fuelRemaining - 4.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (fuelRemaining - 4.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: true
      },
      {
        conjunction_id: activeConj._id,
        option_code: 'OP-C',
        name: 'Cross-Track Burn',
        maneuver_type: 'Normal/Antinormal',
        purpose: 'Safety First Avoidance',
        good_for: 'Maximum miss distance',
        delta_v_ms: 0.15,
        fuel_cost_kg: 8.0,
        fuel_label: 'Medium',
        safety_score: 99,
        new_miss_distance_km: 7.2,
        mission_delay_minutes: 40,
        tasks_lost: 4,
        tasks_affected: 4,
        battery_impact_percent: 28,
        ground_station_dependency: 'Bengaluru',
        risk_after_maneuver: 'VERY LOW',
        deorbit_reserve_status: (fuelRemaining - 8.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, fuelRemaining - 8.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: fuelRemaining - 8.0 - 18.0,
        blocked: (fuelRemaining - 8.0 < 18.0),
        blocked_reason: (fuelRemaining - 8.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (fuelRemaining - 8.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      }
    ];

    for (const opt of options) {
      await ManeuverOption.create(opt);
    }

    activeConjunctionId = activeConj._id;

    // Emit socket event
    const io = req.app.get('socketio');
    if (io) {
      io.emit("conjunction_alert", {
        id: activeConj._id,
        satellite_a: satellite_id,
        satellite_b: 'debris-custom',
        closest_approach_time: closestApproach,
        timeOffsetSeconds: 37 * 60,
        distance_km: distance_km,
        probability: probability || 0.000222,
        urgency: risk_level?.toLowerCase() === 'critical' ? 'critical' : 'medium',
        status: 'active'
      });
    }

    res.json(activeConj);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/cortex/conjunction/simulate
router.post('/conjunction/simulate', async (req, res) => {
  try {
    // Clean up existing conjunctions and options to prevent overflow
    await ConjunctionEvent.deleteMany({});
    await CortexEvent.deleteMany({});
    await ManeuverOption.deleteMany({});
    await OperatorDecision.deleteMany({});
    await ReplanningResult.deleteMany({});

    // Reset all satellites to safe risk_status and initial fuel budgets
    const defaultFuels = {
      'sat-1': 450, 'sat-2': 125, 'sat-3': 310, 'sat-4': 180, 'sat-5': 48,
      'sat-6': 95, 'sat-7': 250, 'sat-8': 290, 'sat-9': 210, 'sat-10': 160, 'sat-11': 80
    };
    for (const satId of Object.keys(defaultFuels)) {
      await Satellite.findOneAndUpdate({ satelliteId: satId }, { fuel_budget: defaultFuels[satId], risk_status: 'safe' });
    }

    const satellites = await Satellite.find();
    
    // Choose to generate 1 or 2 active conjunctions (sometime two issues can also come together)
    const numConjunctions = Math.random() < 0.5 ? 1 : 2;
    
    // Filter out ISS (sat-1) to avoid clutter, shuffle and pick target satellites
    const candidateSats = satellites.filter(s => s.satelliteId !== 'sat-1');
    candidateSats.sort(() => 0.5 - Math.random());

    let targetSats = [];
    if (numConjunctions === 2) {
      targetSats = candidateSats.slice(0, 2);
    } else {
      targetSats = [candidateSats[0]];
    }

    const MOCK_THREAT_NAMES = [
      { name: 'Space Debris 48291', type: 'Space Debris', id: 'debris-48291' },
      { name: 'Cosmos 2251 Fragment', type: 'Rocket Fragment', id: 'debris-2251' },
      { name: 'Fengyun-1C Particle', type: 'Space Debris', id: 'debris-1083' },
      { name: 'Delta II Rocket Body', type: 'Spent Upper Stage', id: 'debris-7729' },
      { name: 'SL-8 Rocket Debris', type: 'Space Debris', id: 'debris-9042' }
    ];

    let createdConjunctions = [];
    const io = req.app.get('socketio');

    for (let i = 0; i < targetSats.length; i++) {
      const targetSat = targetSats[i];
      const threatObj = MOCK_THREAT_NAMES[(Math.floor(Math.random() * MOCK_THREAT_NAMES.length) + i) % MOCK_THREAT_NAMES.length];
      
      const tcaMinutes = 37 + i * 20; // 37 mins for first, 57 mins for second
      const closestApproach = new Date(Date.now() + tcaMinutes * 60000).toISOString();
      const missDistance = 120 - i * 30; // 120m for first, 90m for second
      const relVelocity = 13.8 + i * 1.5;
      
      const classificationScore = calculateThreatScore(0.000222, missDistance, relVelocity, 0.91, tcaMinutes);
      
      const activeConj = await ConjunctionEvent.create({
        satellite_id: targetSat.satelliteId,
        satellite_name: targetSat.name,
        threat_object_id: threatObj.id,
        threat_object_name: threatObj.name,
        threat_object_type: threatObj.type,
        data_source: 'CelesTrak',
        tracking_sources: ['Space-Track', 'CelesTrak', 'CDM Feed', 'Internal Simulator'],
        cdm_id: `CDM-2026-084${92 + i}`,
        tle_age_hours: 2.4,
        data_confidence: 91,
        last_updated_minutes_ago: 14,
        confidence_status: 'GREEN',
        time_to_closest_approach_minutes: tcaMinutes,
        closest_approach_time: closestApproach,
        miss_distance_meters: missDistance,
        collision_probability_ratio: '1 in 4,500',
        collision_probability_decimal: 0.000222,
        relative_velocity_kms: relVelocity,
        object_uncertainty: 'Low',
        normalized_collision_probability: 1.0,
        normalized_miss_distance_inverse: 0.88,
        normalized_relative_velocity: 0.92,
        normalized_tca_urgency: 0.79,
        classification_score: classificationScore,
        threat_level: classificationScore >= 70 ? 'HIGH' : 'MEDIUM',
        status: 'active',
        loop_cycle: currentLoopCycle
      });

      // Also create CortexEvent to sync the dashboard alarms list
      await CortexEvent.create({
        _id: activeConj._id,
        threatLevel: classificationScore >= 70 ? 'critical' : 'medium',
        collisionProbability: 0.000222,
        maneuverDecision: 'Engage Committee Recommendation',
        deltaV: 0.08,
        fuelConsumption: 4.0,
        affectedTasks: i === 0 ? ["Flood Monitoring Scan"] : ["Broadband Grid Traffic Optimization"],
        status: 'active',
        satellite_a: targetSat.satelliteId,
        satellite_b: threatObj.id,
        satellite_id: targetSat.satelliteId,
        satellite_name: targetSat.name,
        threat_object_id: threatObj.id,
        threat_object_name: threatObj.name,
        closest_approach_time: closestApproach,
        timeOffsetSeconds: tcaMinutes * 60,
        distance_km: missDistance / 1000,
        probability: 0.000222,
        urgency: classificationScore >= 70 ? 'critical' : 'medium'
      });

      // Set affected satellite risk_status to critical
      await Satellite.findOneAndUpdate({ satelliteId: targetSat.satelliteId }, { risk_status: 'critical' });

      // Create Maneuver Options
      const options = [
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-A',
          name: 'Along-Track Burn',
          maneuver_type: 'Prograde/Retrograde',
          purpose: 'Fuel Optimized Avoidance',
          good_for: 'Minimal fuel burn, longer horizon',
          delta_v_ms: 0.05,
          fuel_cost_kg: 1.0,
          fuel_label: 'Very Low',
          safety_score: 91,
          new_miss_distance_km: 2.8,
          mission_delay_minutes: 25,
          tasks_lost: 2,
          tasks_affected: 2,
          battery_impact_percent: 12,
          ground_station_dependency: 'Bengaluru / Hyderabad',
          risk_after_maneuver: 'LOW',
          deorbit_reserve_status: (targetSat.fuel_budget - 1.0 < 18.0) ? 'BLOCKED' : 'SAFE',
          fuel_after_maneuver_kg: Math.max(0, targetSat.fuel_budget - 1.0),
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 1.0 - 18.0,
          blocked: (targetSat.fuel_budget - 1.0 < 18.0),
          blocked_reason: (targetSat.fuel_budget - 1.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
          regulatory_status: (targetSat.fuel_budget - 1.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
          recommended: false
        },
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-B',
          name: 'Radial Burn',
          maneuver_type: 'Radial In/Out',
          purpose: 'Judge Recommended / Fast Response',
          good_for: 'Preserving key scheduling tasks',
          delta_v_ms: 0.08,
          fuel_cost_kg: 4.0,
          fuel_label: 'Low',
          safety_score: 94,
          new_miss_distance_km: 3.4,
          mission_delay_minutes: 18,
          tasks_lost: 1,
          tasks_affected: 1,
          battery_impact_percent: 18,
          ground_station_dependency: 'Hyderabad',
          risk_after_maneuver: 'LOW',
          deorbit_reserve_status: (targetSat.fuel_budget - 4.0 < 18.0) ? 'BLOCKED' : 'SAFE',
          fuel_after_maneuver_kg: Math.max(0, targetSat.fuel_budget - 4.0),
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 4.0 - 18.0,
          blocked: (targetSat.fuel_budget - 4.0 < 18.0),
          blocked_reason: (targetSat.fuel_budget - 4.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
          regulatory_status: (targetSat.fuel_budget - 4.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
          recommended: true
        },
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-C',
          name: 'Cross-Track Burn',
          maneuver_type: 'Normal/Antinormal',
          purpose: 'Safety First Avoidance',
          good_for: 'Maximum miss distance',
          delta_v_ms: 0.15,
          fuel_cost_kg: 8.0,
          fuel_label: 'Medium',
          safety_score: 99,
          new_miss_distance_km: 7.2,
          mission_delay_minutes: 40,
          tasks_lost: 4,
          tasks_affected: 4,
          battery_impact_percent: 28,
          ground_station_dependency: 'Bengaluru',
          risk_after_maneuver: 'VERY LOW',
          deorbit_reserve_status: (targetSat.fuel_budget - 8.0 < 18.0) ? 'BLOCKED' : 'SAFE',
          fuel_after_maneuver_kg: Math.max(0, targetSat.fuel_budget - 8.0),
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 8.0 - 18.0,
          blocked: (targetSat.fuel_budget - 8.0 < 18.0),
          blocked_reason: (targetSat.fuel_budget - 8.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
          regulatory_status: (targetSat.fuel_budget - 8.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
          recommended: false
        },
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-D',
          name: 'Combined Burn',
          maneuver_type: 'Combined Vectors',
          purpose: 'Precision Maneuver',
          good_for: 'Accurate trajectory offset',
          delta_v_ms: 0.11,
          fuel_cost_kg: 6.0,
          fuel_label: 'Medium',
          safety_score: 97,
          new_miss_distance_km: 5.1,
          mission_delay_minutes: 35,
          tasks_lost: 2,
          tasks_affected: 2,
          battery_impact_percent: 22,
          ground_station_dependency: 'Hyderabad',
          risk_after_maneuver: 'VERY LOW',
          deorbit_reserve_status: (targetSat.fuel_budget - 6.0 < 18.0) ? 'BLOCKED' : 'SAFE',
          fuel_after_maneuver_kg: Math.max(0, targetSat.fuel_budget - 6.0),
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 6.0 - 18.0,
          blocked: (targetSat.fuel_budget - 6.0 < 18.0),
          blocked_reason: (targetSat.fuel_budget - 6.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
          regulatory_status: (targetSat.fuel_budget - 6.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
          recommended: false
        },
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-E',
          name: 'Delayed Burn',
          maneuver_type: 'Delayed Response',
          purpose: 'Hold for tracking update',
          good_for: 'Waiting for new sensor pass',
          delta_v_ms: 0.06,
          fuel_cost_kg: 3.0,
          fuel_label: 'Low',
          safety_score: 86,
          new_miss_distance_km: 1.9,
          mission_delay_minutes: 20,
          tasks_lost: 1,
          tasks_affected: 1,
          battery_impact_percent: 15,
          ground_station_dependency: 'Svalbard',
          risk_after_maneuver: 'MEDIUM until data update',
          deorbit_reserve_status: (targetSat.fuel_budget - 3.0 < 18.0) ? 'BLOCKED' : 'SAFE',
          fuel_after_maneuver_kg: Math.max(0, targetSat.fuel_budget - 3.0),
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 3.0 - 18.0,
          blocked: (targetSat.fuel_budget - 3.0 < 18.0),
          blocked_reason: (targetSat.fuel_budget - 3.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
          regulatory_status: (targetSat.fuel_budget - 3.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
          recommended: false
        },
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-F',
          name: 'No Burn / Monitor Only',
          maneuver_type: 'Passive tracking',
          purpose: 'Zero delta-V profile',
          good_for: 'Preserving fuel, high risk tolerance',
          delta_v_ms: 0,
          fuel_cost_kg: 0,
          fuel_label: 'None',
          safety_score: 55,
          new_miss_distance_km: 0.12,
          mission_delay_minutes: 0,
          tasks_lost: 0,
          tasks_affected: 0,
          battery_impact_percent: 0,
          ground_station_dependency: 'None',
          risk_after_maneuver: 'MEDIUM',
          deorbit_reserve_status: 'SAFE',
          fuel_after_maneuver_kg: targetSat.fuel_budget,
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 18.0,
          blocked: false,
          blocked_reason: '',
          regulatory_status: 'COMPLIANT',
          recommended: false
        },
        {
          conjunction_id: activeConj._id,
          option_code: 'OP-G',
          name: 'Safe Mode + Maneuver',
          maneuver_type: 'Emergency payload shutoff',
          purpose: 'Maximum safety recovery',
          good_for: 'Extreme space weather or secondary risks',
          delta_v_ms: 0.12,
          fuel_cost_kg: 32.0,
          fuel_label: 'Extreme',
          safety_score: 98,
          new_miss_distance_km: 6.8,
          mission_delay_minutes: 60,
          tasks_lost: 3,
          tasks_affected: 3,
          battery_impact_percent: 40,
          ground_station_dependency: 'Hyderabad',
          risk_after_maneuver: 'MINIMAL',
          deorbit_reserve_status: (targetSat.fuel_budget - 32.0 < 18.0) ? 'BLOCKED' : 'SAFE',
          fuel_after_maneuver_kg: Math.max(0, targetSat.fuel_budget - 32.0),
          required_deorbit_reserve_kg: 18.0,
          reserve_margin_kg: targetSat.fuel_budget - 32.0 - 18.0,
          blocked: (targetSat.fuel_budget - 32.0 < 18.0),
          blocked_reason: (targetSat.fuel_budget - 32.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
          regulatory_status: (targetSat.fuel_budget - 32.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
          recommended: false
        }
      ];

      for (const opt of options) {
        await ManeuverOption.create(opt);
      }

      createdConjunctions.push(activeConj);

      // Emit socket event for each alert
      if (io) {
        io.emit("conjunction_alert", {
          id: activeConj._id,
          satellite_a: targetSat.satelliteId,
          satellite_b: threatObj.id,
          closest_approach_time: closestApproach,
          timeOffsetSeconds: tcaMinutes * 60,
          distance_km: missDistance / 1000,
          probability: 0.000222,
          urgency: classificationScore >= 70 ? 'critical' : 'medium',
          status: 'active'
        });
      }
    }

    // Set first conjunction as active
    activeConjunctionId = createdConjunctions[0]._id;

    // Return first active conjunction
    res.json(createdConjunctions[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/maneuver-options/:conjunction_id
router.get('/maneuver-options/:conjunction_id', async (req, res) => {
  try {
    const list = await ManeuverOption.find({ conjunction_id: req.params.conjunction_id });
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/arbitration/:conjunction_id
router.get('/arbitration/:conjunction_id', async (req, res) => {
  try {
    const activeConj = await ConjunctionEvent.findById(req.params.conjunction_id);
    let nameA = "Sentinel-2A";
    let fuelVal = 48;
    if (activeConj) {
      nameA = activeConj.satellite_name;
      const sat = await Satellite.findOne({ satelliteId: activeConj.satellite_id });
      if (sat) {
        fuelVal = sat.fuel_budget;
      }
    }

    const arbitration = {
      conjunction_id: req.params.conjunction_id,
      satellite_a: {
        name: nameA,
        fuel: fuelVal,
        priority: "HIGH",
        cost: 4,
        fuel_after: Math.max(0, fuelVal - 4),
        margin: Math.max(0, fuelVal - 4 - 18),
        gs_visibility: "YES",
        score: 72
      },
      satellite_b: {
        name: activeConj ? activeConj.threat_object_name : "ImagingSat-07",
        fuel: 72,
        priority: "MEDIUM",
        cost: 2,
        fuel_after: 70,
        margin: 48,
        gs_visibility: "YES",
        score: 89,
        recommended: true
      },
      recommendation: {
        satellite: activeConj ? activeConj.threat_object_name : "ImagingSat-07",
        reason: `Higher fuel margin (+48 kg vs +${Math.max(0, fuelVal - 4 - 18).toFixed(1)} kg), lower mission priority, lower maneuver cost (2 kg vs 4 kg), equivalent ground visibility.`,
        confidence: 89
      },
      weights: {
        fuel_margin: 35,
        priority_protection: 30,
        cost: 20,
        gs_visibility: 15
      }
    };
    res.json(arbitration);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/debate/:conjunction_id
router.get('/debate/:conjunction_id', async (req, res) => {
  try {
    const activeConj = await ConjunctionEvent.findById(req.params.conjunction_id);
    const taskName = (activeConj && activeConj.affectedTasks && activeConj.affectedTasks.length > 0)
      ? activeConj.affectedTasks[0]
      : "scheduled payload task";

    // Return AI committee debate responses
    const debate = {
      conjunction_id: req.params.conjunction_id,
      fuel_agent: {
        recommendation: "Along-Track Burn",
        reason: "Lowest ΔV (0.05 m/s) and fuel cost (1.0 kg). Preserves orbital lifetime budget and maintains regulatory compliance.",
        confidence: 84
      },
      risk_agent: {
        recommendation: "Cross-Track Burn",
        reason: "Maximizes miss distance (7.2 km) and safety margin (99% score). Bypasses primary LEO debris clouds safely.",
        confidence: 91
      },
      mission_agent: {
        recommendation: "Radial Burn",
        reason: `Radial trajectory change (0.08 m/s) loses only 1 high-priority observation scan. Preserves ${taskName}.`,
        confidence: 88
      },
      judge: {
        recommendation: "Radial Burn",
        confidence: 91,
        explanation: `Radial Burn optimizes safety (94%) and mission continuity (1 task lost), using only 4.0 kg fuel and maintaining a safety margin above the deorbit floor.`,
        scoring_matrix: [
          { name: "Option A (Along-Track)", fuel: 95, safety: 78, mission: 82, weighted: 84.2 },
          { name: "Option B (Radial)", fuel: 82, safety: 88, mission: 94, weighted: 87.6, winner: true },
          { name: "Option C (Cross-Track)", fuel: 61, safety: 99, mission: 64, weighted: 74.3 }
        ]
      },
      learning_note: "Weights adjusted by learning loop based on past operator overrides."
    };
    res.json(debate);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/cortex/decision
router.post('/decision', async (req, res) => {
  const {
    conjunction_id,
    recommended_maneuver_option_id,
    selected_maneuver_option_id,
    decision_type,
    approved,
    manual_override,
    override_reason,
    override_reason_text,
    operator_name
  } = req.body;

  try {
    const decision = await OperatorDecision.create({
      conjunction_id,
      recommended_maneuver_option_id,
      selected_maneuver_option_id,
      decision_type,
      approved,
      manual_override,
      override_reason,
      override_reason_text,
      operator_name: operator_name || 'ESA Flight Controller',
      authority: approved ? 'Operator Approved' : 'Override Selected',
      decision_timestamp: new Date().toISOString(),
      status: 'executed',
      notes: manual_override ? `Manual Override due to ${override_reason}: ${override_reason_text}` : 'Radial burn decision approved.'
    });

    const activeConj = await ConjunctionEvent.findById(conjunction_id);
    const selectedOpt = await ManeuverOption.findById(selected_maneuver_option_id);

    // Apply manual override learning loop if applicable
    if (manual_override && activeConj) {
      const prevWeights = { ...agentWeights };
      
      // Overridden agent is the risk or fuel agent depending on recommendation
      // Chosen agent matches the override reason
      let overridden = 'riskAverse';
      let chosen = 'fuelConservative';

      if (override_reason === 'Protect mission observation') {
        chosen = 'missionFirst';
      } else if (override_reason === 'Preserve fuel') {
        chosen = 'fuelConservative';
      }

      agentWeights[overridden] = Math.max(0.05, agentWeights[overridden] - 0.02);
      agentWeights[chosen] = Math.min(0.90, agentWeights[chosen] + 0.03);

      // Normalize to sum to 1
      const total = agentWeights.fuelConservative + agentWeights.riskAverse + agentWeights.missionFirst;
      agentWeights.fuelConservative = Number((agentWeights.fuelConservative / total).toFixed(3));
      agentWeights.riskAverse = Number((agentWeights.riskAverse / total).toFixed(3));
      agentWeights.missionFirst = Number((agentWeights.missionFirst / total).toFixed(3));

      // Log Learning Event
      await LearningEvent.create({
        conjunction_id,
        ai_recommended_option_id: recommended_maneuver_option_id,
        operator_selected_option_id: selected_maneuver_option_id,
        overridden_agent: overridden,
        chosen_agent: chosen,
        override_reason,
        outcome: 'threat_avoided',
        threat_avoided: true,
        fuel_saved_or_lost_kg: (selectedOpt ? selectedOpt.fuel_cost_kg : 4.0) - 4.0,
        tasks_saved_or_lost: (selectedOpt ? selectedOpt.tasks_lost : 1) - 1,
        final_risk_level: selectedOpt ? selectedOpt.risk_after_maneuver : 'LOW',
        geometry_class: 'Coplanar LEO Conjunction',
        previous_weights: prevWeights,
        updated_weights: { ...agentWeights },
        weight_delta: {
          fuelConservative: agentWeights.fuelConservative - prevWeights.fuelConservative,
          riskAverse: agentWeights.riskAverse - prevWeights.riskAverse,
          missionFirst: agentWeights.missionFirst - prevWeights.missionFirst
        },
        created_at: new Date().toISOString()
      });
    }

    // Update satellite fuel
    let fuelRemainingVal = 44;
    if (activeConj && selectedOpt) {
      const sat = await Satellite.findOne({ satelliteId: activeConj.satellite_id });
      if (sat) {
        fuelRemainingVal = Math.max(0, sat.fuel_budget - selectedOpt.fuel_cost_kg);
        await Satellite.findOneAndUpdate({ satelliteId: activeConj.satellite_id }, { fuel_budget: fuelRemainingVal, risk_status: 'safe' });
      }

      // Mitigate active conjunction in both tables
      await ConjunctionEvent.findByIdAndUpdate(conjunction_id, { status: 'mitigated' });
      await CortexEvent.findOneAndUpdate({ _id: conjunction_id }, { status: 'mitigated' });

      // Check for any remaining active conjunctions
      const remainingActive = await ConjunctionEvent.find({ status: 'active' });
      if (remainingActive.length > 0) {
        activeConjunctionId = remainingActive[0]._id;
      } else {
        activeConjunctionId = null;
      }

      // Emit real-time socket updates
      const io = req.app.get('socketio');
      if (io) {
        io.emit("conjunction_alert", {
          id: activeConj._id,
          satellite_a: activeConj.satellite_id,
          satellite_b: activeConj.threat_object_id,
          status: "mitigated",
          nextActiveId: activeConjunctionId
        });
        io.emit("fuel_remaining", {
          satellite_id: activeConj.satellite_id,
          fuel_budget: fuelRemainingVal
        });
        
        // Rerun scheduler and broadcast update
        const activeSats = await Satellite.find();
        const tasks = await ScheduleTask.find();
        const mappedSats = activeSats.map(s => ({ id: s.satelliteId, fuel_budget: s.fuel_budget }));
        const mappedTasks = tasks.map(t => ({
          id: t._id,
          satellite_id: t.satellite_id,
          task_name: t.taskName || t.task_name,
          window_start: t.startTime || t.window_start,
          window_end: t.endTime || t.window_end,
          priority: t.priority,
          fuel_cost: t.fuel_cost,
          status: t.status
        }));

        const scheduled = scheduleTasks(mappedSats, mappedTasks);
        for (const sTask of scheduled) {
          await ScheduleTask.findOneAndUpdate({ _id: sTask.id }, { status: sTask.status });
        }
        const finalTasks = await ScheduleTask.find();
        io.emit("schedule_updated", finalTasks);
      }
    }

    res.json({ success: true, decision });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/whatif/:conjunction_id/:scenario
router.get('/whatif/:conjunction_id/:scenario', async (req, res) => {
  const { scenario } = req.params;
  try {
    let riskTimeline = [];
    let debrisProbability = 0;
    let fuelRemaining = 44;
    let tasksLost = 1;
    let missionScore = 94;
    let riskLevel = 'LOW';

    if (scenario === 'No Action') {
      riskTimeline = [
        { time: 'T+0h', risk: 10 },
        { time: 'T+1h', risk: 85 },
        { time: 'T+6h', risk: 75 },
        { time: 'T+24h', risk: 60 },
        { time: 'T+72h', risk: 45 }
      ];
      debrisProbability = 84.8;
      fuelRemaining = 48;
      tasksLost = 0;
      missionScore = 55;
      riskLevel = 'CRITICAL';
    } else if (scenario === 'Along-Track') {
      riskTimeline = [
        { time: 'T+0h', risk: 5 },
        { time: 'T+1h', risk: 15 },
        { time: 'T+6h', risk: 8 },
        { time: 'T+24h', risk: 4 },
        { time: 'T+72h', risk: 1 }
      ];
      debrisProbability = 1.2;
      fuelRemaining = 47;
      tasksLost = 2;
      missionScore = 91;
      riskLevel = 'LOW';
    } else if (scenario === 'Radial') {
      riskTimeline = [
        { time: 'T+0h', risk: 3 },
        { time: 'T+1h', risk: 8 },
        { time: 'T+6h', risk: 4 },
        { time: 'T+24h', risk: 2 },
        { time: 'T+72h', risk: 0 }
      ];
      debrisProbability = 0.4;
      fuelRemaining = 44;
      tasksLost = 1;
      missionScore = 94;
      riskLevel = 'LOW';
    } else if (scenario === 'Cross-Track') {
      riskTimeline = [
        { time: 'T+0h', risk: 1 },
        { time: 'T+1h', risk: 2 },
        { time: 'T+6h', risk: 1 },
        { time: 'T+24h', risk: 0 },
        { time: 'T+72h', risk: 0 }
      ];
      debrisProbability = 0.05;
      fuelRemaining = 40;
      tasksLost = 4;
      missionScore = 88;
      riskLevel = 'VERY LOW';
    } else if (scenario === 'Delay Maneuver') {
      riskTimeline = [
        { time: 'T+0h', risk: 15 },
        { time: 'T+1h', risk: 35 },
        { time: 'T+6h', risk: 20 },
        { time: 'T+24h', risk: 10 },
        { time: 'T+72h', risk: 5 }
      ];
      debrisProbability = 12.4;
      fuelRemaining = 45;
      tasksLost = 1;
      missionScore = 82;
      riskLevel = 'MEDIUM';
    } else if (scenario === 'ImagingSat-07') {
      riskTimeline = [
        { time: 'T+0h', risk: 2 },
        { time: 'T+1h', risk: 6 },
        { time: 'T+6h', risk: 3 },
        { time: 'T+24h', risk: 1 },
        { time: 'T+72h', risk: 0 }
      ];
      debrisProbability = 0.3;
      fuelRemaining = 48; // Sentinel-2A preserves all fuel
      tasksLost = 0;
      missionScore = 97;
      riskLevel = 'LOW';
    }

    res.json({
      scenario,
      riskTimeline,
      debrisProbability,
      fuelRemaining,
      tasksLost,
      missionScore,
      riskLevel,
      groundStationImpact: 'No conflicts detected after shift',
      debrisGenerationRisk: debrisProbability > 50 ? 'HIGH' : 'LOW'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/ground-station-check/:conjunction_id/:maneuver_option_id
router.get('/ground-station-check/:conjunction_id/:maneuver_option_id', async (req, res) => {
  try {
    const conflict = {
      original_downlink: "18:20 IST Bengaluru",
      post_maneuver_downlink: "18:40 IST Bengaluru",
      conflict: "Bengaluru booked by WeatherSat-03 at 18:35 IST.",
      resolution: "Shift downlink to Hyderabad Station at 18:42 IST (Recommended).",
      options: [
        { name: "Shift to Hyderabad 18:42 IST", status: "Recommended", loss: "Negligible" },
        { name: "Delay Bengaluru by 14 min", status: "Risky (data buffer lag)", loss: "Medium" },
        { name: "Compress low-priority payload", status: "Non-optimal", loss: "30% packet loss" }
      ],
      selected: {
        station: "Hyderabad Station",
        data_delay: "+14 min",
        impact: "Negligible",
        grid_allocation: [
          { time: "18:20", bengaluru: "Sentinel-2A (Maneuvered)", hyderabad: "FREE" },
          { time: "18:35", bengaluru: "WeatherSat-03 (Reserved)", hyderabad: "FREE" },
          { time: "18:42", bengaluru: "WeatherSat-03", hyderabad: "Sentinel-2A (Allocated)" }
        ]
      }
    };
    res.json(conflict);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/replan/:conjunction_id
router.get('/replan/:conjunction_id', async (req, res) => {
  try {
    const result = {
      conjunction_id: req.params.conjunction_id,
      inputs: {
        fuel_remaining: 44,
        deorbit_reserve: 18,
        available_fuel: 26,
        battery: 76,
        ground_station: "Hyderabad 18:42 IST"
      },
      schedule_comparison: [
        { task: "Flood Monitoring", before: "17:20", after: "17:20", status: "KEPT", priority: "HIGH" },
        { task: "Agriculture Scan", before: "18:10", after: "19:40", status: "DELAYED", priority: "MEDIUM" },
        { task: "Night Imaging Pass", before: "22:00", after: "22:00", status: "AT RISK", priority: "MEDIUM" },
        { task: "Oceanic Algae Bloom Mapping", before: "23:30", after: "DROPPED", status: "DROPPED", priority: "LOW" },
        { task: "Delhi Downlink Pass", before: "18:20", after: "18:20", status: "RESCHEDULED", priority: "HIGH" },
        { task: "Hyderabad Downlink Pass", before: "18:42", after: "18:42", status: "SUBSTITUTED", priority: "HIGH" }
      ],
      constraint_propagation: "44 kg remaining → 18 kg reserve floor → 26 kg available → tasks ranked by priority/fuel-cost ratio → low priority tasks dropped from bottom up."
    };

    // Save replanning result
    await ReplanningResult.create({
      conjunction_id: req.params.conjunction_id,
      fuel_remaining_kg: 44,
      deorbit_reserve_kg: 18,
      available_fuel_kg: 26,
      battery_percent: 76,
      selected_ground_station: "Hyderabad Station",
      selected_ground_station_time: "18:42 IST",
      tasks_kept: ["Flood Monitoring"],
      tasks_delayed: ["Agriculture Scan"],
      tasks_rescheduled: ["Delhi Downlink Pass"],
      tasks_dropped: ["Oceanic Algae Bloom Mapping"],
      mission_score: 94,
      mission_health: 94,
      ground_station_conflict_resolved: true,
      data_delay_minutes: 14,
      created_at: new Date().toISOString()
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/learning/history
router.get('/learning/history', async (req, res) => {
  try {
    const list = await LearningEvent.find({});
    res.json({
      weights: agentWeights,
      history: list
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/cortex/report/:conjunction_id
router.get('/report/:conjunction_id', async (req, res) => {
  try {
    const decision = await OperatorDecision.findOne({ conjunction_id: req.params.conjunction_id });
    const isOverride = decision ? decision.manual_override : false;
    const activeConj = await ConjunctionEvent.findById(req.params.conjunction_id);

    let satName = "Sentinel-2A";
    let threatName = "Space Debris 48291";
    let wasDist = "120 m";
    let fuelRem = 44.0;

    if (activeConj) {
      satName = activeConj.satellite_name;
      threatName = activeConj.threat_object_name;
      wasDist = `${activeConj.miss_distance_meters} m`;
      const sat = await Satellite.findOne({ satelliteId: activeConj.satellite_id });
      if (sat) {
        fuelRem = sat.fuel_budget;
      }
    }

    const report = {
      title: "CORTEX LOOP CYCLE COMPLETE",
      threat_resolved: "YES",
      satellite: satName,
      threat_object: threatName,
      selected_maneuver: isOverride ? "Along-Track Burn" : "Radial Burn",
      authority: isOverride ? "Operator Manual Override" : "Operator Approved",
      collision_avoided: "YES",
      miss_distance: isOverride ? "2.8 km" : "3.4 km",
      was_distance: wasDist,
      risk_reduction: "99.98%",
      fuel_consumed: isOverride ? "1.0 kg" : "4.0 kg",
      fuel_remaining: `${fuelRem.toFixed(1)} kg`,
      deorbit_reserve: "SAFE",
      reserve_margin: `+${Math.max(0, fuelRem - 18).toFixed(1)} kg margin`,
      regulatory_status: "COMPLIANT",
      tasks_completed_percent: 94,
      tasks_rescheduled_count: 2,
      tasks_dropped_count: 1,
      ground_station_conflict_resolved: "Resolved (Shifted to Hyderabad)",
      data_confidence: "91% GREEN",
      mission_health: "STABLE",
      overall_mission_score: 94,
      learning_update: isOverride ? "Applied weight re-calibration" : "AI recommendations followed",
      next_loop_readiness: "ACTIVE"
    };
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/cortex/telemetry/update
router.post('/telemetry/update', async (req, res) => {
  try {
    const { fuel, satellite_id } = req.body;
    const targetSatId = satellite_id || 'sat-5';
    if (fuel !== undefined) {
      await Satellite.findOneAndUpdate({ satelliteId: targetSatId }, { fuel_budget: fuel });
    }
    res.json({ success: true, fuel });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
