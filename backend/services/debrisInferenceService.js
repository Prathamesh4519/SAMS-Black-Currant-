/**
 * debrisInferenceService.js
 *
 * Manages the lifecycle of the Python debris_inference_worker.py subprocess.
 * Spawns once at module load time and keeps the process alive for the entire
 * server lifetime. All inference requests are serialised over stdin/stdout
 * using a newline-delimited JSON protocol that the worker already understands.
 *
 * Usage:
 *   import { predictDebrisRisk } from './services/debrisInferenceService.js';
 *   const result = await predictDebrisRisk({ altitude, inclination, ... });
 */

import { spawn, execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Configuration ────────────────────────────────────────────────────────────

// The model directory — matches the default search path inside the Python worker
const MODEL_DIR = process.env.DEBRIS_MODEL_DIR
  || path.resolve(__dirname, '..', '..', '..', 'models');

// Python executable — use `py` launcher (Windows, 3.14 confirmed available)
const PYTHON_CMD = process.env.PYTHON_CMD || 'py';

// Path to the existing inference worker
const WORKER_SCRIPT = path.resolve(__dirname, 'debris_inference_worker.py');

// ─── State ────────────────────────────────────────────────────────────────────

// ─── State ────────────────────────────────────────────────────────────────────

let workerProcess = null;
let lineBuffer = '';
let requestCounter = 0;
const pendingRequests = new Map(); // id → { resolve, reject, timer }
let useJsFallback = false;

// ─── JS Fallback Physics-based Calibration Model ──────────────────────────────

function calculateJsFallback(payload) {
  const altitude = Number(payload.altitude);
  const inclination = Number(payload.inclination);
  const eccentricity = Number(payload.eccentricity);
  const mission_duration = Number(payload.mission_duration);
  const relative_velocity = payload.relative_velocity !== undefined && payload.relative_velocity !== ''
    ? Number(payload.relative_velocity)
    : 0;

  // 1. Calculate Small Debris Density
  let density = 15.0; // base density
  if (altitude >= 300 && altitude <= 2000) {
    // Peak 1: 800 km LEO congestion
    const dist1 = Math.abs(altitude - 800);
    if (dist1 < 300) {
      density += 120.0 * Math.exp(-Math.pow(dist1 / 150.0, 2));
    }
    // Peak 2: 1200 km congestion
    const dist2 = Math.abs(altitude - 1200);
    if (dist2 < 400) {
      density += 200.0 * Math.exp(-Math.pow(dist2 / 200.0, 2));
    }
  } else if (altitude > 2000) {
    density += 5.0;
  }

  // Inclination factor: polar/sun-sync orbits are much denser (80 to 105 degrees)
  let incFactor = 1.0;
  if (inclination >= 80 && inclination <= 105) {
    incFactor = 1.5 + 0.5 * (1.0 - Math.min(1.0, Math.abs(inclination - 97.6) / 10.0));
  }
  density *= incFactor;

  // Eccentricity factor
  density *= (1.0 + eccentricity * 10.0);

  const d_clamped = Math.max(0.0, density);

  // 2. Calculate Collision Probability
  const velocity = relative_velocity > 0 ? relative_velocity : 7.5;
  const exposure = mission_duration * velocity * d_clamped;
  const collision_probability = 1.0 - Math.exp(-exposure * 3.5e-6);
  const p_clamped = Math.max(0.0, Math.min(1.0, collision_probability));

  // 3. Determine Risk Level
  let risk_level = 'LOW';
  if (p_clamped >= 0.05 || d_clamped >= 200) {
    risk_level = 'CRITICAL';
  } else if (p_clamped >= 0.01 || d_clamped >= 100) {
    risk_level = 'HIGH';
  } else if (p_clamped >= 0.001 || d_clamped >= 30) {
    risk_level = 'MEDIUM';
  }

  // 4. Calculate Safety Score (mirroring safety_score_service.py)
  const max_density = 15081.08794766184;
  const weights = {
    collision_probability: 0.55,
    normalized_debris_density: 0.25,
    risk_factor: 0.20
  };
  const risk_map = {
    LOW: 0.1,
    MEDIUM: 0.4,
    HIGH: 0.7,
    CRITICAL: 1.0
  };

  const log_density = Math.log1p(d_clamped);
  const log_max = Math.log1p(max_density);
  let normalized_density = log_density / log_max;
  normalized_density = Math.max(0.0, Math.min(1.0, normalized_density));

  const risk_factor = risk_map[risk_level] || 0.1;

  const hazard = (weights.collision_probability * p_clamped) + 
                 (weights.normalized_debris_density * normalized_density) + 
                 (weights.risk_factor * risk_factor);

  const safety_val = 100.0 * Math.pow(1.0 - hazard, 2);
  const safety_score = Math.max(0.0, Math.min(100.0, Math.round(safety_val * 100) / 100));

  // 5. Map to Safety Status
  let safety_status = 'Critical';
  if (safety_score >= 90.0) {
    safety_status = 'Excellent';
  } else if (safety_score >= 75.0) {
    safety_status = 'Safe';
  } else if (safety_score >= 60.0) {
    safety_status = 'Moderate Risk';
  } else if (safety_score >= 40.0) {
    safety_status = 'High Risk';
  } else if (safety_score >= 20.0) {
    safety_status = 'Dangerous';
  }

  return {
    risk_level,
    collision_probability: p_clamped,
    small_debris_density: d_clamped,
    safety_score,
    safety_status
  };
}

// ─── Spawn & lifecycle ────────────────────────────────────────────────────────

function spawnWorker() {
  let executable = PYTHON_CMD;
  let args = [WORKER_SCRIPT];

  // If PYTHON_CMD is default 'py' and it's not found on system PATH, check for uv
  let useUv = false;
  const userProfile = process.env.USERPROFILE || process.env.HOME || '';
  const uvPath = path.join(userProfile, '.local', 'bin', 'uv.exe');

  if (executable === 'py') {
    // Check if py is available
    try {
      execSync('where py', { stdio: 'ignore' });
    } catch {
      // py is not available. Check if uv is available.
      if (fs.existsSync(uvPath)) {
        useUv = true;
      } else {
        // Also check if uv is on PATH
        try {
          execSync('where uv', { stdio: 'ignore' });
          useUv = true;
        } catch {
          // No uv either, check if python is on PATH
          try {
            execSync('where python', { stdio: 'ignore' });
            executable = 'python';
          } catch {
            // Fall back to 'py' and let it report error
          }
        }
      }
    }
  }

  if (useUv) {
    const uvCmd = fs.existsSync(uvPath) ? uvPath : 'uv';
    executable = uvCmd;
    args = [
      'run',
      '--with', 'scikit-learn',
      '--with', 'joblib',
      '--with', 'numpy',
      '--with', 'pandas',
      '--with', 'catboost',
      '--with', 'xgboost',
      '--with', 'lightgbm',
      'python',
      WORKER_SCRIPT
    ];
  }

  console.log('[debris-inference] Spawning Python worker:', executable, args.join(' '));
  console.log('[debris-inference] Model directory:', MODEL_DIR);

  const proc = spawn(executable, args, {
    env: { ...process.env, DEBRIS_MODEL_DIR: MODEL_DIR },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  proc.stdout.setEncoding('utf8');
  proc.stderr.setEncoding('utf8');

  // ── stdout: newline-delimited JSON responses ──
  proc.stdout.on('data', (chunk) => {
    lineBuffer += chunk;
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop(); // keep incomplete last chunk

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        console.error('[debris-inference] Failed to parse worker stdout:', trimmed);
        continue;
      }

      if (msg.type === 'startup_error') {
        console.error('[debris-inference] Worker startup error:', msg.error);
        // Reject all pending requests
        for (const [, entry] of pendingRequests) {
          clearTimeout(entry.timer);
          entry.reject(new Error('Debris worker failed to start: ' + msg.error));
        }
        pendingRequests.clear();
        return;
      }

      const entry = pendingRequests.get(msg.id);
      if (!entry) {
        console.warn('[debris-inference] Received response for unknown id:', msg.id);
        continue;
      }

      clearTimeout(entry.timer);
      pendingRequests.delete(msg.id);

      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error || 'Unknown inference error'));
      }
    }
  });

  // ── stderr: forward worker logs to server console ──
  proc.stderr.on('data', (data) => {
    process.stderr.write('[debris-worker] ' + data);
  });

  // ── Exit: reject all pending and schedule restart ──
  proc.on('exit', (code, signal) => {
    console.warn(`[debris-inference] Worker exited (code=${code}, signal=${signal})`);
    workerProcess = null;

    for (const [, entry] of pendingRequests) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Debris worker exited unexpectedly'));
    }
    pendingRequests.clear();

    if (code === 9009 || code === 1) {
      console.warn('[debris-inference] Worker exited with missing environment error (Python not found). Enabling JavaScript fallback mode.');
      useJsFallback = true;
    }

    // Restart after 3 seconds to handle transient failures, only if not using fallback
    if (code !== 0 && !useJsFallback) {
      console.log('[debris-inference] Restarting worker in 3 s...');
      setTimeout(() => {
        workerProcess = spawnWorker();
      }, 3000);
    }
  });

  proc.on('error', (err) => {
    console.error('[debris-inference] Failed to spawn worker:', err.message);
    console.warn('[debris-inference] Enabling JavaScript fallback mode for debris predictions.');
    useJsFallback = true;
    if (err.code === 'ENOENT') {
      console.error(
        `[debris-inference] Could not find Python executable "${PYTHON_CMD}". ` +
        'Set the PYTHON_CMD environment variable to the correct path.'
      );
    }
  });

  return proc;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Send an inference request to the Python worker.
 *
 * @param {object} payload  - { altitude, inclination, eccentricity, mission_duration, relative_velocity? }
 * @param {number} [timeoutMs=15000] - Per-request timeout in milliseconds
 * @returns {Promise<{ risk_level: string, collision_probability: number, small_debris_density: number }>}
 */
export function predictDebrisRisk(payload, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (useJsFallback) {
      try {
        const result = calculateJsFallback(payload);
        return resolve(result);
      } catch (err) {
        return reject(new Error('JS fallback inference failed: ' + err.message));
      }
    }

    if (!workerProcess || workerProcess.exitCode !== null) {
      return reject(new Error('Debris inference worker is not running'));
    }

    const id = `req-${++requestCounter}`;

    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        reject(new Error(`Inference request ${id} timed out after ${timeoutMs} ms`));
      }
    }, timeoutMs);

    pendingRequests.set(id, { resolve, reject, timer });

    const message = JSON.stringify({ id, payload }) + '\n';

    try {
      workerProcess.stdin.write(message);
    } catch (err) {
      clearTimeout(timer);
      pendingRequests.delete(id);
      reject(new Error('Failed to write to worker stdin: ' + err.message));
    }
  });
}

/**
 * Returns true if the worker process is alive and ready, or fallback is enabled.
 */
export function isWorkerReady() {
  return useJsFallback || (workerProcess !== null && workerProcess.exitCode === null);
}

// ─── Initialise on import ─────────────────────────────────────────────────────

workerProcess = spawnWorker();

// Graceful shutdown
process.on('exit', () => {
  if (workerProcess) {
    workerProcess.kill();
  }
});
