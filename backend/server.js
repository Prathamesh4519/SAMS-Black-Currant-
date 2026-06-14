import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

import { connectDB } from './dbManager.js';
import { User } from './models/User.js';
import { Satellite } from './models/Satellite.js';
import { MissionPlan } from './models/MissionPlan.js';
import { ScheduleTask } from './models/ScheduleTask.js';
import { CortexEvent } from './models/CortexEvent.js';
import { SatelliteImage } from './models/SatelliteImage.js';
import { ConjunctionEvent } from './models/ConjunctionEvent.js';
import { ManeuverOption } from './models/ManeuverOption.js';
import { OperatorDecision } from './models/OperatorDecision.js';
import { LearningEvent } from './models/LearningEvent.js';
import { ReplanningResult } from './models/ReplanningResult.js';

import { authMiddleware } from './authMiddleware.js';
import { parseTLE, propagateSatellite, getOrbitPath, findCloseApproach } from './orbitPropagator.js';
import { scheduleTasks } from './scheduler.js';
import { runDebate } from './aiDebate.js';
import { parseCommand } from './commandParser.js';
import globalIntelRouter from './routes/globalIntelRoutes.js';
import cortexRouter from './routes/cortexRoutes.js';
import missionRouter from './routes/missionRoutes.js';
import missionsRouter from './routes/missionsRouter.js';
import planningRouter from './routes/planningRoutes.js';
import debrisRouter from './routes/debrisRoutes.js';
import { propagateAllSatellites } from './services/celesTrakService.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'cortex-secret-mission-key-2026';

app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});
app.set('socketio', io);

// Connect to Database (MongoDB with JSON File Fallback)
connectDB().then(() => {
  seedDatabase();
});

// Seed data constants
const INITIAL_SATELLITES = [
  {
    id: "sat-1",
    name: "ISS (ZARYA)",
    norad_id: "25544",
    tle_line1: "1 25544U 98067A   26159.57638889  .00016717  00000-0  30280-3 0  9995",
    tle_line2: "2 25544  51.6418  24.8430 0005322  93.4561 266.7583 15.49842838571239",
    fuel_budget: 450.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 420 },
    risk_status: "safe"
  },
  {
    id: "sat-2",
    name: "STARLINK-32012",
    norad_id: "54201",
    tle_line1: "1 54201U 22135A   26159.25000000  .00005234  00000-0  23145-3 0  9991",
    tle_line2: "2 54201  53.2145  85.4321 0001421 112.4356 247.9823 15.02342312154321",
    fuel_budget: 120.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 540 },
    risk_status: "safe"
  },
  {
    id: "sat-3",
    name: "HUBBLE SPACE TELESCOPE",
    norad_id: "20580",
    tle_line1: "1 20580U 90037B   26159.42152778  .00000351  00000-0  11812-4 0  9998",
    tle_line2: "2 20580  28.4687 114.5612 0002871  45.1232 315.1123 14.99234213192312",
    fuel_budget: 310.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 535 },
    risk_status: "safe"
  },
  {
    id: "sat-4",
    name: "NOAA-19",
    norad_id: "33591",
    tle_line1: "1 33591U 09005A   26159.61041667  .00000121  00000-0  48212-4 0  9999",
    tle_line2: "2 33591  98.7102 321.4321 0013402 180.2312 179.8923 14.12034231892312",
    fuel_budget: 180.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 850 },
    risk_status: "safe"
  },
  {
    id: "sat-5",
    name: "Sentinel-2AM",
    norad_id: "41335",
    tle_line1: "1 41335U 16011A   26159.51041667  .00000015  00000-0  12042-4 0  9997",
    tle_line2: "2 41335  98.6512  42.1234 0001150  90.4321 269.8234 14.18021345601234",
    fuel_budget: 48.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 810 },
    risk_status: "safe"
  },
  {
    id: "sat-6",
    name: "ONEWEB-0042",
    norad_id: "45115",
    tle_line1: "1 45115U 20008E   26159.12345678  .00000054  00000-0  10423-4 0  9992",
    tle_line2: "2 45115  87.9012 190.2312 0001021 220.4532 139.8123 12.87102341254321",
    fuel_budget: 95.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 1200 },
    risk_status: "safe"
  },
  {
    id: "sat-7",
    name: "LANDSAT 8",
    norad_id: "39078",
    tle_line1: "1 39078U 13008A   26159.34567890  .00000030  00000-0  10123-4 0  9993",
    tle_line2: "2 39078  98.2014  75.1245 0001200  85.2314 274.8912 14.57102345123456",
    fuel_budget: 250.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 705 },
    risk_status: "safe"
  },
  {
    id: "sat-8",
    name: "SENTINEL-3A",
    norad_id: "41336",
    tle_line1: "1 41336U 16011B   26159.51041667  .00000015  00000-0  12042-4 0  9997",
    tle_line2: "2 41336  98.6512  42.1234 0001150  90.4321 269.8234 14.18021345601234",
    fuel_budget: 290.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 815 },
    risk_status: "safe"
  },
  {
    id: "sat-9",
    name: "METOP-B",
    norad_id: "38771",
    tle_line1: "1 38771U 12049A   26159.41025641  .00000012  00000-0  11042-4 0  9994",
    tle_line2: "2 38771  98.7012 110.1234 0001100  95.4321 264.6789 14.21023456123456",
    fuel_budget: 210.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 817 },
    risk_status: "safe"
  },
  {
    id: "sat-10",
    name: "AQUA",
    norad_id: "27424",
    tle_line1: "1 27424U 02022A   26159.20135791  .00000045  00000-0  10023-4 0  9995",
    tle_line2: "2 27424  98.2145 150.1234 0000890  80.2314 280.1123 14.58023451123456",
    fuel_budget: 160.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 708 },
    risk_status: "safe"
  },
  {
    id: "sat-11",
    name: "ENVISAT",
    norad_id: "27386",
    tle_line1: "1 27386U 02009A   26159.15124151  .00000089  00000-0  10567-4 0  9996",
    tle_line2: "2 27386  98.5412 210.4321 0001500  75.1234 285.3421 14.32014561123456",
    fuel_budget: 80.0,
    current_position: { x: 0, y: 0, z: 0, lat: 0, lon: 0, alt: 790 },
    risk_status: "safe"
  }
];

const INITIAL_TASKS = [
  {
    satellite_id: "sat-1",
    taskName: "ISS Science Experiment Rack",
    target: "Low Gravity Physics Lab",
    startTime: 1,
    endTime: 3,
    priority: 4,
    fuel_cost: 0,
    batteryRequirement: 40,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-1",
    taskName: "Astronaut Comms Uplink",
    target: "Johnson Space Center Pass",
    startTime: 6,
    endTime: 7,
    priority: 5,
    fuel_cost: 0,
    batteryRequirement: 30,
    downlinkRequirement: true,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-2",
    taskName: "Broadband Grid Traffic Optimization",
    target: "North America Coverage Area",
    startTime: 2,
    endTime: 5,
    priority: 3,
    fuel_cost: 5,
    batteryRequirement: 25,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-2",
    taskName: "Ka-Band Telemetry Pass",
    target: "Goes Station",
    startTime: 8,
    endTime: 9,
    priority: 4,
    fuel_cost: 0,
    batteryRequirement: 20,
    downlinkRequirement: true,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-3",
    taskName: "Deep Field Galaxy Spectrometry",
    target: "Ursa Major Deep Survey",
    startTime: 3,
    endTime: 8,
    priority: 4,
    fuel_cost: 0,
    batteryRequirement: 60,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-3",
    taskName: "HST Gyroscope Calibration",
    target: "Internal Balance Check",
    startTime: 10,
    endTime: 11,
    priority: 3,
    fuel_cost: 2,
    batteryRequirement: 30,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-4",
    taskName: "Hurricane Tracker Thermal Scan",
    target: "Gulf of Mexico",
    startTime: 5,
    endTime: 7,
    priority: 5,
    fuel_cost: 0,
    batteryRequirement: 40,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-4",
    taskName: "Atmospheric Sounder Uplink",
    target: "Wallops Ground Link",
    startTime: 9,
    endTime: 10,
    priority: 3,
    fuel_cost: 0,
    batteryRequirement: 20,
    downlinkRequirement: true,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-5",
    taskName: "Flood Monitoring Scan",
    target: "Mediterranean Coastline",
    startTime: 2,
    endTime: 3,
    priority: 5,
    fuel_cost: 0,
    batteryRequirement: 35,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-5",
    taskName: "Agriculture Crop Pass",
    target: "Central Europe Zone",
    startTime: 4,
    endTime: 6,
    priority: 3,
    fuel_cost: 0,
    batteryRequirement: 20,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-5",
    taskName: "Night Observation Pass",
    target: "Delhi Urban Zone",
    startTime: 8,
    endTime: 9,
    priority: 3,
    fuel_cost: 0,
    batteryRequirement: 30,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-5",
    taskName: "Oceanic Algae Bloom Mapping",
    target: "North Sea Bloom",
    startTime: 10,
    endTime: 12,
    priority: 2,
    fuel_cost: 5,
    batteryRequirement: 40,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-5",
    taskName: "ESA Telemetry Ground Pass",
    target: "Svalbard Ground Station",
    startTime: 5,
    endTime: 6,
    priority: 5,
    fuel_cost: 0,
    batteryRequirement: 25,
    downlinkRequirement: true,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-6",
    taskName: "Polar Broadband Pass",
    target: "North Pole Grid",
    startTime: 4,
    endTime: 5,
    priority: 4,
    fuel_cost: 3,
    batteryRequirement: 25,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-6",
    taskName: "User Terminal Handshake Scan",
    target: "Canada North Link",
    startTime: 7,
    endTime: 9,
    priority: 2,
    fuel_cost: 0,
    batteryRequirement: 20,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-7",
    taskName: "Forestry Biomass Survey",
    target: "Amazon Rain Forest",
    startTime: 3,
    endTime: 5,
    priority: 3,
    fuel_cost: 4,
    batteryRequirement: 45,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-7",
    taskName: "Glacier Velocity Scan",
    target: "Greenland Ice Sheet",
    startTime: 11,
    endTime: 13,
    priority: 4,
    fuel_cost: 0,
    batteryRequirement: 35,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-8",
    taskName: "Sea Surface Temp Capture",
    target: "Pacific Warm Pool",
    startTime: 1,
    endTime: 4,
    priority: 3,
    fuel_cost: 2,
    batteryRequirement: 40,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-8",
    taskName: "Ocean Color Radiometry Scan",
    target: "Gulf Stream Crossing",
    startTime: 7,
    endTime: 9,
    priority: 4,
    fuel_cost: 0,
    batteryRequirement: 30,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-9",
    taskName: "Polar Orbit Meteorological Scan",
    target: "Svalbard Sector",
    startTime: 2,
    endTime: 4,
    priority: 5,
    fuel_cost: 0,
    batteryRequirement: 35,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-9",
    taskName: "Space Weather Radiation Logging",
    target: "Magnetosphere Scan",
    startTime: 10,
    endTime: 12,
    priority: 3,
    fuel_cost: 2,
    batteryRequirement: 25,
    downlinkRequirement: true,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-10",
    taskName: "Evaporation Rate Monitoring",
    target: "Saharan Desert",
    startTime: 3,
    endTime: 6,
    priority: 4,
    fuel_cost: 5,
    batteryRequirement: 40,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-10",
    taskName: "Global Water Vapor Profile Scan",
    target: "Pacific Atmospheric River",
    startTime: 8,
    endTime: 10,
    priority: 3,
    fuel_cost: 0,
    batteryRequirement: 30,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-11",
    taskName: "ASAR Radar Terrain Map",
    target: "Himalayas Region",
    startTime: 4,
    endTime: 7,
    priority: 4,
    fuel_cost: 6,
    batteryRequirement: 50,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  },
  {
    satellite_id: "sat-11",
    taskName: "MERIS Coastal Water Scan",
    target: "Arabian Sea Coast",
    startTime: 12,
    endTime: 14,
    priority: 2,
    fuel_cost: 0,
    batteryRequirement: 30,
    downlinkRequirement: false,
    status: "scheduled",
    conflictStatus: "nominal"
  }
];

// Helper to seed database
const seedDatabase = async () => {
  try {
    console.log("Resetting and seeding demo database with 11 satellites...");
    
    // Clear collections
    await Satellite.deleteMany({});
    await ScheduleTask.deleteMany({});
    await ConjunctionEvent.deleteMany({});
    await CortexEvent.deleteMany({});
    await ManeuverOption.deleteMany({});
    await OperatorDecision.deleteMany({});
    await ReplanningResult.deleteMany({});
    await SatelliteImage.deleteMany({});
    await User.deleteMany({});

    // Seed User
    const hashedPassword = await bcrypt.hash('password123', 10);
    await User.create({
      name: 'ESA Flight Controller',
      email: 'operator@cortex.esa',
      password: hashedPassword,
      organization: 'ESA'
    });

    // Seed All 11 Satellites
    for (const s of INITIAL_SATELLITES) {
      await Satellite.create({
        satelliteId: s.id,
        name: s.name,
        norad_id: s.norad_id,
        orbitType: 'LEO',
        missionType: s.id === 'sat-1' ? 'Space Station' : s.id === 'sat-3' ? 'Astronomy' : 'Earth Observation',
        fuel_budget: s.fuel_budget,
        tle_line1: s.tle_line1,
        tle_line2: s.tle_line2,
        status: 'active',
        risk_status: s.risk_status
      });
    }

    // Seed Tasks for all satellites
    for (const t of INITIAL_TASKS) {
      await ScheduleTask.create(t);
    }

    // Select a random LEO satellite (excluding ISS sat-1) to face the initial threat
    const candidates = INITIAL_SATELLITES.filter(s => s.id !== 'sat-1');
    const randomSat = candidates[Math.floor(Math.random() * candidates.length)];
    
    // Update this random satellite's risk_status to critical in DB
    await Satellite.findOneAndUpdate({ satelliteId: randomSat.id }, { risk_status: 'critical' });

    // Find its first task to set as affected tasks
    const satTasks = INITIAL_TASKS.filter(t => t.satellite_id === randomSat.id);
    const affectedTaskNames = satTasks.length > 0 ? [satTasks[0].taskName] : ["Standard Telemetry Link"];

    // Seed one collision event scenario that automatically drives the entire CORTEX workflow
    const closestApproach = new Date(Date.now() + 37 * 60000).toISOString();
    const demoConjunction = await ConjunctionEvent.create({
      satellite_id: randomSat.id,
      satellite_name: randomSat.name,
      threat_object_id: 'debris-48291',
      threat_object_name: 'Space Debris 48291',
      threat_object_type: 'Space Debris',
      data_source: 'CelesTrak',
      tracking_sources: ['Space-Track', 'CelesTrak', 'CDM Feed', 'Internal Simulator'],
      cdm_id: 'CDM-2026-08492',
      tle_age_hours: 2.4,
      data_confidence: 91,
      last_updated_minutes_ago: 14,
      confidence_status: 'GREEN',
      time_to_closest_approach_minutes: 37,
      closest_approach_time: closestApproach,
      miss_distance_meters: 120,
      collision_probability_ratio: '1 in 4,500',
      collision_probability_decimal: 0.000222,
      relative_velocity_kms: 13.8,
      object_uncertainty: 'Low',
      normalized_collision_probability: 1.0,
      normalized_miss_distance_inverse: 0.88,
      normalized_relative_velocity: 0.92,
      normalized_tca_urgency: 0.79,
      classification_score: 72,
      threat_level: 'HIGH',
      status: 'active',
      loop_cycle: 3
    });

    // Also seed matching CortexEvent for alerts list
    await CortexEvent.create({
      _id: demoConjunction._id,
      threatLevel: 'critical',
      collisionProbability: 0.000222,
      maneuverDecision: 'Engage Committee Recommendation',
      deltaV: 0.08,
      fuelConsumption: 4.0,
      affectedTasks: affectedTaskNames,
      status: 'active',
      satellite_a: randomSat.id,
      satellite_b: 'debris-48291',
      satellite_id: randomSat.id,
      satellite_name: randomSat.name,
      threat_object_id: 'debris-48291',
      threat_object_name: 'Space Debris 48291',
      closest_approach_time: closestApproach,
      timeOffsetSeconds: 2220,
      distance_km: 0.12,
      probability: 0.000222,
      urgency: 'critical'
    });

    // Seed Maneuver Options for this Conjunction using dynamic fuel budget calculations
    const options = [
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 1.0 - 18.0,
        mission_delay_minutes: 25,
        tasks_lost: 2,
        tasks_affected: 2,
        battery_impact_percent: 12,
        ground_station_dependency: 'Bengaluru / Hyderabad',
        risk_after_maneuver: 'LOW',
        deorbit_reserve_status: (randomSat.fuel_budget - 1.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, randomSat.fuel_budget - 1.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 1.0 - 18.0,
        blocked: (randomSat.fuel_budget - 1.0 < 18.0),
        blocked_reason: (randomSat.fuel_budget - 1.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (randomSat.fuel_budget - 1.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      },
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 4.0 - 18.0,
        mission_delay_minutes: 18,
        tasks_lost: 1,
        tasks_affected: 1,
        battery_impact_percent: 18,
        ground_station_dependency: 'Hyderabad',
        risk_after_maneuver: 'LOW',
        deorbit_reserve_status: (randomSat.fuel_budget - 4.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, randomSat.fuel_budget - 4.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 4.0 - 18.0,
        blocked: (randomSat.fuel_budget - 4.0 < 18.0),
        blocked_reason: (randomSat.fuel_budget - 4.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (randomSat.fuel_budget - 4.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: true
      },
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 8.0 - 18.0,
        mission_delay_minutes: 40,
        tasks_lost: 4,
        tasks_affected: 4,
        battery_impact_percent: 28,
        ground_station_dependency: 'Bengaluru',
        risk_after_maneuver: 'VERY LOW',
        deorbit_reserve_status: (randomSat.fuel_budget - 8.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, randomSat.fuel_budget - 8.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 8.0 - 18.0,
        blocked: (randomSat.fuel_budget - 8.0 < 18.0),
        blocked_reason: (randomSat.fuel_budget - 8.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (randomSat.fuel_budget - 8.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      },
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 6.0 - 18.0,
        mission_delay_minutes: 35,
        tasks_lost: 2,
        tasks_affected: 2,
        battery_impact_percent: 22,
        ground_station_dependency: 'Hyderabad',
        risk_after_maneuver: 'VERY LOW',
        deorbit_reserve_status: (randomSat.fuel_budget - 6.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, randomSat.fuel_budget - 6.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 6.0 - 18.0,
        blocked: (randomSat.fuel_budget - 6.0 < 18.0),
        blocked_reason: (randomSat.fuel_budget - 6.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (randomSat.fuel_budget - 6.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      },
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 3.0 - 18.0,
        mission_delay_minutes: 20,
        tasks_lost: 1,
        tasks_affected: 1,
        battery_impact_percent: 15,
        ground_station_dependency: 'Svalbard',
        risk_after_maneuver: 'MEDIUM until data update',
        deorbit_reserve_status: (randomSat.fuel_budget - 3.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, randomSat.fuel_budget - 3.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 3.0 - 18.0,
        blocked: (randomSat.fuel_budget - 3.0 < 18.0),
        blocked_reason: (randomSat.fuel_budget - 3.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (randomSat.fuel_budget - 3.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      },
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 18.0,
        mission_delay_minutes: 0,
        tasks_lost: 0,
        tasks_affected: 0,
        battery_impact_percent: 0,
        ground_station_dependency: 'None',
        risk_after_maneuver: 'MEDIUM',
        deorbit_reserve_status: 'SAFE',
        fuel_after_maneuver_kg: randomSat.fuel_budget,
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 18.0,
        blocked: false,
        blocked_reason: '',
        regulatory_status: 'COMPLIANT',
        recommended: false
      },
      {
        conjunction_id: demoConjunction._id,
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
        margin: randomSat.fuel_budget - 32.0 - 18.0,
        mission_delay_minutes: 60,
        tasks_lost: 3,
        tasks_affected: 3,
        battery_impact_percent: 40,
        ground_station_dependency: 'Hyderabad',
        risk_after_maneuver: 'MINIMAL',
        deorbit_reserve_status: (randomSat.fuel_budget - 32.0 < 18.0) ? 'BLOCKED' : 'SAFE',
        fuel_after_maneuver_kg: Math.max(0, randomSat.fuel_budget - 32.0),
        required_deorbit_reserve_kg: 18.0,
        reserve_margin_kg: randomSat.fuel_budget - 32.0 - 18.0,
        blocked: (randomSat.fuel_budget - 32.0 < 18.0),
        blocked_reason: (randomSat.fuel_budget - 32.0 < 18.0) ? 'Deorbit Reserve Constraint Failed' : '',
        regulatory_status: (randomSat.fuel_budget - 32.0 < 18.0) ? 'NON-COMPLIANT' : 'COMPLIANT',
        recommended: false
      }
    ];

    for (const opt of options) {
      await ManeuverOption.create(opt);
    }

    // Seed mock images
    await SatelliteImage.create({
      satelliteId: randomSat.id,
      imageUrl: "/images/earth_observation_1.jpg",
      location: "Mediterranean Sea Coastline",
      imageType: "Earth Observation",
      status: "nominal",
      aiSummary: `${randomSat.name} observation nominal. High-density structures verified. Cloud coverage 8%.`
    });
  } catch (err) {
    console.error("Error seeding database:", err);
  }
};

// Simulation State
let simTimeSec = 0;
const SIM_SPEED_MULTIPLIER = 120; // 2 minutes of orbit per 1 second of wall time

// Live socket telemetry updates loop
setInterval(async () => {
  try {
    simTimeSec += SIM_SPEED_MULTIPLIER;
    const satellites = await Satellite.find();
    const tasks = await ScheduleTask.find();

    const updatedSatellites = satellites.map(sat => {
      const elements = parseTLE(sat.tle_line1, sat.tle_line2);
      // Check if this satellite currently has a scheduled CAM task
      const hasCAM = tasks.some(t => t.satellite_id === sat.satelliteId && t.taskName.includes("CAM") && t.status === "scheduled");
      const deltaV = hasCAM ? 20.0 : null;

      const pos = propagateSatellite(elements, simTimeSec, deltaV);
      return {
        id: sat.satelliteId,
        name: sat.name,
        norad_id: sat.norad_id || (sat.satelliteId === 'sat-1' ? '25544' : '54201'),
        fuel_budget: sat.fuel_budget,
        risk_status: sat.risk_status,
        current_position: pos
      };
    });

    io.emit("orbit_update", {
      simTimeSec,
      satellites: updatedSatellites
    });
  } catch (err) {
    console.error("Telemetry socket loop error:", err);
  }
}, 3000);

// Global Satellite Intelligence broadcast loop (every 4 seconds)
setInterval(() => {
  try {
    const list = propagateAllSatellites();
    io.emit("global_intel_update", {
      timestamp: new Date().toISOString(),
      satellites: list
    });
  } catch (err) {
    console.error("Global intel socket update error:", err);
  }
}, 4000);

// Periodic Global Intel alerts generator (every 12 seconds)
const GLOBAL_ALERT_MESSAGES = [
  { type: "image", message: "New Sentinel-2AM observation capture uploaded to Copernicus Data Space." },
  { type: "visibility", message: "ISS (ZARYA) has entered visibility sector of Svalbard Ground Station." },
  { type: "conjunction", message: "ALERT: Debris track collision hazard detected for STARLINK-32012. Conjunction probability 0.04%." },
  { type: "comms", message: "WARNING: Solar flare ionization causing telemetry signal drop on NOAA-19 (-12dB)." }
];

setInterval(() => {
  try {
    const randomAlert = GLOBAL_ALERT_MESSAGES[Math.floor(Math.random() * GLOBAL_ALERT_MESSAGES.length)];
    io.emit("global_intel_alert", {
      id: "alert-" + Date.now(),
      timestamp: new Date().toISOString(),
      ...randomAlert
    });
  } catch (err) {
    console.error("Alert broadcast error:", err);
  }
}, 12000);

// API Endpoints

app.use('/api/global-intel', globalIntelRouter);
app.use('/api/cortex', cortexRouter);
app.use('/api/mission', missionRouter);
app.use('/api/missions', missionsRouter);
app.use('/api/planning', planningRouter);
app.use('/api/debris', debrisRouter);

app.get('/api/orbits', async (req, res) => {
  try {
    const list = await Satellite.find();
    const orbits = {};
    for (const s of list) {
      const path = getOrbitPath(s.tle_line1, s.tle_line2, 120);
      orbits[s.satelliteId || s.id] = path;
    }
    res.json(orbits);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 1. AUTHENTICATION
app.post('/api/auth/signup', async (req, res) => {
  const { name, email, password, organization } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: "Missing required fields." });
  }

  try {
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ error: "Email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      organization
    });

    const token = jwt.sign({ id: user._id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, organization: user.organization } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password required." });
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ error: "Invalid credentials." });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(400).json({ error: "Invalid credentials." });
    }

    const token = jwt.sign({ id: user._id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, organization: user.organization } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. PLANNING CRUD (Protected)
app.get('/api/planning', authMiddleware, async (req, res) => {
  try {
    const plans = await MissionPlan.find();
    res.json(plans);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/planning', authMiddleware, async (req, res) => {
  try {
    const plan = await MissionPlan.create(req.body);
    // Auto-create initial schedule tasks based on plan targets
    if (plan.targets && plan.targets.length > 0) {
      const activeSats = await Satellite.find();
      if (activeSats.length > 0) {
        let hourOffset = 2;
        for (const target of plan.targets) {
          await ScheduleTask.create({
            satellite_id: activeSats[0].satelliteId,
            taskName: `Observation of ${target.name}`,
            target: target.name,
            startTime: hourOffset,
            endTime: hourOffset + 2,
            batteryRequirement: 30,
            downlinkRequirement: false,
            priority: target.priority || 3,
            fuel_cost: 0,
            status: "scheduled"
          });
          hourOffset += 4;
        }
      }
    }
    res.json(plan);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/planning/:id', authMiddleware, async (req, res) => {
  try {
    const updated = await MissionPlan.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/planning/:id', authMiddleware, async (req, res) => {
  try {
    await MissionPlan.deleteOne({ _id: req.params.id });
    res.json({ message: "Mission plan deleted successfully." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. SCHEDULING CRUD
app.get(['/api/scheduling', '/api/tasks'], async (req, res) => {
  try {
    const tasks = await ScheduleTask.find();
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(['/api/scheduling', '/api/tasks'], authMiddleware, async (req, res) => {
  try {
    const task = await ScheduleTask.create(req.body);
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put(['/api/scheduling/:id', '/api/tasks/:id'], authMiddleware, async (req, res) => {
  try {
    const updated = await ScheduleTask.findByIdAndUpdate(req.params.id, req.body, { new: true });
    
    // Broadcast updated tasks list to all socket clients to sync UI in real-time
    const tasks = await ScheduleTask.find();
    io.emit("schedule_updated", tasks);
    
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete(['/api/scheduling/:id', '/api/tasks/:id'], authMiddleware, async (req, res) => {
  try {
    await ScheduleTask.deleteOne({ _id: req.params.id });
    res.json({ message: "Task deleted successfully." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3.1. TASK RERANKING
app.post('/api/tasks/rerank', authMiddleware, async (req, res) => {
  try {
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
    res.json(finalTasks);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. CORTEX REPLANNING PIPELINE
app.get('/api/conjunctions', async (req, res) => {
  try {
    const conjunctions = await CortexEvent.find();
    res.json(conjunctions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/cortex/status', async (req, res) => {
  try {
    const active = await CortexEvent.find({ status: 'active' });
    res.json(active);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/conjunction/trigger-demo', async (req, res) => {
  try {
    const satellites = await Satellite.find();
    const satA = satellites.find(s => s.satelliteId === "sat-2") || satellites[0];
    const satB = satellites.find(s => s.satelliteId === "sat-3") || satellites[1];

    const approach = findCloseApproach(satA, satB);

    const newConjunction = await CortexEvent.create({
      threatLevel: "critical",
      collisionProbability: 0.0084,
      maneuverDecision: "Engage Committee Recommendation",
      deltaV: 25.0,
      fuelConsumption: 25.0,
      affectedTasks: ["Broadband Grid Traffic Optimization", "Deep Field Galaxy Spectrometry"],
      status: "active"
    });

    // Update risk status on satellites
    await Satellite.findOneAndUpdate({ satelliteId: satA.satelliteId }, { risk_status: "critical" });
    await Satellite.findOneAndUpdate({ satelliteId: satB.satelliteId }, { risk_status: "critical" });

    // Emit event
    const socketPayload = {
      id: newConjunction._id,
      satellite_a: satA.satelliteId,
      satellite_b: satB.satelliteId,
      closest_approach_time: new Date(Date.now() + 16200000).toISOString(), // T+4.5 Hours
      timeOffsetSeconds: 16200,
      distance_km: 1.42,
      probability: 0.0084,
      urgency: "critical",
      status: "active"
    };

    io.emit("conjunction_alert", socketPayload);
    res.json(socketPayload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/agents/debate', async (req, res) => {
  const { conjunction_id } = req.body;
  try {
    io.emit("debate_started", { conjunction_id });
    
    // Run mock debate after a short timeout to let client animate
    setTimeout(() => {
      const debateResult = {
        id: "debate-" + Date.now(),
        conjunction_id,
        agent_a_response: "Agent Fuel: Recommends 15 m/s burn. Executing burn saves payload instruments, but limits future duration by 14 days.",
        agent_b_response: "Agent Risk: Recommends 25 m/s burn. Miss distance must exceed 50km to bypass LEO debris clouds.",
        agent_c_response: "Agent Mission: Delaying orbit burn by 1 hour preserves ground connection. Telemetry pass takes priority.",
        judge_verdict: "Judge: BURN DECISION APPROVED. Target satellite STARLINK-32012 will execute a 25 m/s burn at T-1h. Overlapping science scans will be deferred.",
        confidence_score: 0.94
      };
      io.emit("debate_result", debateResult);
    }, 2500);

    res.json({ message: "Debate committee engaged." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cam/execute', async (req, res) => {
  const { satellite_id, conjunction_id } = req.body;
  try {
    const sat = await Satellite.findOne({ satelliteId: satellite_id });
    if (!sat) return res.status(404).json({ error: "Satellite not found." });

    // Deduct fuel budget
    const updatedFuel = Math.max(0, sat.fuel_budget - 25.0);
    await Satellite.findOneAndUpdate({ satelliteId: satellite_id }, { fuel_budget: updatedFuel, risk_status: "safe" });
    
    // Reset warning status of other sat
    const otherSatId = satellite_id === "sat-2" ? "sat-3" : "sat-2";
    await Satellite.findOneAndUpdate({ satelliteId: otherSatId }, { risk_status: "safe" });

    // Mark event mitigated
    await CortexEvent.findOneAndUpdate({ _id: conjunction_id }, { status: "mitigated" });

    // Insert CAM task
    await ScheduleTask.create({
      satellite_id: satellite_id,
      taskName: "CAM Collision Avoidance Burn",
      target: "Collision avoidance path",
      startTime: 3.5,
      endTime: 4.5,
      batteryRequirement: 50,
      downlinkRequirement: true,
      priority: 10,
      fuel_cost: 25.0,
      status: "scheduled"
    });

    // Rerun Scheduler and update tasks statuses
    const activeSats = await Satellite.find();
    let tasks = await ScheduleTask.find();
    
    const mappedSats = activeSats.map(s => ({ id: s.satelliteId, fuel_budget: s.fuel_budget }));
    const mappedTasks = tasks.map(t => ({
      id: t._id,
      satellite_id: t.satellite_id,
      task_name: t.taskName,
      window_start: t.startTime,
      window_end: t.endTime,
      priority: t.priority,
      fuel_cost: t.fuel_cost,
      status: t.status
    }));

    const scheduled = scheduleTasks(mappedSats, mappedTasks);

    // Save scheduled statuses back to DB
    for (const sTask of scheduled) {
      await ScheduleTask.findOneAndUpdate({ _id: sTask.id }, { status: sTask.status });
    }

    const finalTasks = await ScheduleTask.find();

    io.emit("fuel_remaining", { satellite_id, fuel_budget: updatedFuel });
    io.emit("conjunction_alert", { id: conjunction_id, status: "mitigated" });
    io.emit("schedule_updated", finalTasks);

    res.json({ success: true, tasks: finalTasks });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/what-if', async (req, res) => {
  const { scenario_name, conjunction_id } = req.body;
  try {
    const timeline = [
      { time: "T-6h", risk: 0.001 },
      { time: "T-4h", risk: 0.003 },
      { time: "T-2h", risk: 0.012 },
      { time: "T-1h", risk: 0.045 },
      { time: "T-30m", risk: 0.280 },
      { time: "T-closest", risk: 0.840 },
      { time: "T+1h", risk: 0.010 }
    ];

    const result = {
      id: "whatif-" + Date.now(),
      scenario_name: scenario_name || "No-Action Collision Track",
      risk_timeline: timeline,
      debris_probability: 84.8,
      recommendation: "CRITICAL: Zero burn will yield debris cascades over orbital vectors."
    };

    io.emit("what_if_result", result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/nl-command', async (req, res) => {
  const { command } = req.body;
  try {
    const result = parseCommand(command);
    if (result.success) {
      const tasks = await ScheduleTask.find();
      io.emit("schedule_updated", tasks);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. LIVE SATELLITE FEED & IMAGE CAPTURE
app.get('/api/satellites', async (req, res) => {
  try {
    const list = await Satellite.find();
    const formatted = list.map(s => {
      const doc = s.toObject ? s.toObject() : s;
      return {
        ...doc,
        id: doc.satelliteId || doc.id
      };
    });
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/satellites', authMiddleware, async (req, res) => {
  try {
    const { id, satelliteId, name, norad_id, orbitType, missionType, fuel_budget, tle_line1, tle_line2 } = req.body;
    const actualSatId = satelliteId || id;
    
    const existing = await Satellite.findOne({ satelliteId: actualSatId });
    let result;
    if (existing) {
      result = await Satellite.findOneAndUpdate(
        { satelliteId: actualSatId },
        { name, norad_id, orbitType, missionType, fuel_budget, tle_line1, tle_line2 },
        { new: true }
      );
    } else {
      result = await Satellite.create({
        satelliteId: actualSatId,
        name,
        norad_id,
        orbitType,
        missionType,
        fuel_budget,
        tle_line1,
        tle_line2,
        status: 'active',
        risk_status: 'safe'
      });
    }
    
    const doc = result.toObject ? result.toObject() : result;
    res.json({
      ...doc,
      id: doc.satelliteId || doc.id
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/satellites/:id', authMiddleware, async (req, res) => {
  try {
    const satId = req.params.id;
    await Satellite.deleteOne({ satelliteId: satId });
    await ScheduleTask.deleteMany({ satellite_id: satId });
    res.json({ message: "Satellite deleted successfully." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/satellites/:id', async (req, res) => {
  try {
    const sat = await Satellite.findOne({ satelliteId: req.params.id });
    if (!sat) return res.status(404).json({ error: "Satellite not found." });
    const doc = sat.toObject ? sat.toObject() : sat;
    res.json({
      ...doc,
      id: doc.satelliteId || doc.id
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/satellites/:id/latest-image', async (req, res) => {
  try {
    const img = await SatelliteImage.findOne({ satelliteId: req.params.id });
    res.json(img);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/satellites/:id/telemetry', async (req, res) => {
  try {
    const sat = await Satellite.findOne({ satelliteId: req.params.id });
    if (!sat) return res.status(404).json({ error: "Sat not found." });
    
    // Generate live telemetry calculations
    res.json({
      satelliteId: sat.satelliteId,
      battery: Math.round(70 + Math.random() * 20),
      altitude: Math.round(500 + Math.random() * 50),
      velocity: (7.6 + Math.random() * 0.2).toFixed(2),
      signal: Math.round(85 + Math.random() * 15),
      connection: "stable"
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/satellites/:id/request-capture', authMiddleware, async (req, res) => {
  const satId = req.params.id;
  try {
    io.emit("capture_progress", { satelliteId: satId, progress: 10, status: "Pointing payload lenses..." });
    
    setTimeout(() => {
      io.emit("capture_progress", { satelliteId: satId, progress: 50, status: "Aperture snap in progress..." });
    }, 1500);

    setTimeout(async () => {
      const mockImages = [
        "/images/earth_observation_1.jpg",
        "/images/earth_observation_2.jpg",
        "/images/earth_observation_3.jpg"
      ];
      const randomUrl = mockImages[Math.floor(Math.random() * mockImages.length)];
      
      const newImg = await SatelliteImage.create({
        satelliteId: satId,
        imageUrl: randomUrl,
        location: "Lat 35.12, Long -120.45 (Coastal Zone)",
        imageType: "Earth Observation",
        status: "nominal",
        aiSummary: "Observation complete. Identified localized cyclone formations and cloud coverage at 14%."
      });

      io.emit("capture_complete", newImg);
    }, 3000);

    res.json({ success: true, message: "Capture request queued." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/satellites/:id/analyze-image', authMiddleware, async (req, res) => {
  try {
    const analysisText = "IMAGE ANALYTICS COMPLETED: [Spectral Profile nominal. Infrared heat signatures verify industrial core temperature bounds at 42°C. Land crop vegetation index indicates normal seasonal growth cycles.]";
    res.json({ success: true, analysis: analysisText });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. DASHBOARD
app.get('/api/dashboard', async (req, res) => {
  try {
    const satCount = await Satellite.countDocuments();
    const plansCount = await MissionPlan.countDocuments();
    const tasks = await ScheduleTask.find();
    
    const conflicts = tasks.filter(t => t.status === 'conflict').length;
    const efficiency = tasks.length > 0 ? Math.round(((tasks.length - conflicts) / tasks.length) * 100) : 100;

    res.json({
      satellitesCount: satCount,
      activeMissionsCount: plansCount,
      conflictsCount: conflicts,
      operationsEfficiency: efficiency
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/dashboard/alerts', async (req, res) => {
  try {
    const alerts = await CortexEvent.find({ status: 'active' });
    res.json(alerts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/dashboard/events', async (req, res) => {
  try {
    const tasks = await ScheduleTask.find();
    const events = tasks.slice(0, 15).map(t => ({
      timestamp: new Date().toISOString(),
      source: t.satellite_id.toUpperCase(),
      message: `Task "${t.taskName}" status changed to ${t.status}.`
    }));
    res.json(events);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reset Demo State
app.post('/api/demo/reset', async (req, res) => {
  try {
    await Satellite.deleteMany();
    await ScheduleTask.deleteMany();
    await CortexEvent.deleteMany();
    await SatelliteImage.deleteMany();
    await User.deleteMany();
    
    await seedDatabase();
    simTimeSec = 0;

    const sat = await Satellite.find();
    const tasks = await ScheduleTask.find();

    io.emit("schedule_updated", tasks);
    io.emit("orbit_update", { simTimeSec, satellites: sat });

    res.json({ success: true, message: "Nominal constellation state restored." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Cortex Space Mission Backend listening on port ${PORT}`);
});
