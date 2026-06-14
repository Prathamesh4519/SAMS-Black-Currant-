import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldAlert, AlertTriangle, CheckCircle, XCircle,
  Zap, Activity, BarChart3, Target, Send, RefreshCw,
  Info, ChevronRight, Loader2
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface DebrisFormData {
  altitude: string;
  inclination: string;
  eccentricity: string;
  mission_duration: string;
  relative_velocity: string;
}

interface DebrisPrediction {
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  collision_probability: number;
  small_debris_density: number;
  collision_status: 'SAFE' | 'MONITOR' | 'WARNING' | 'IMMEDIATE_ACTION_REQUIRED';
  risk_score: number;
  safety_score: number;
  safety_status?: string;
  inference_time_ms: number;
  input: {
    altitude: number;
    inclination: number;
    eccentricity: number;
    mission_duration: number;
    relative_velocity: number;
  };
}

// ─── Risk config ──────────────────────────────────────────────────────────────

const RISK_CONFIG = {
  LOW: {
    color: '#00ff66',
    tailwind: 'cyber-green',
    bg: 'bg-cyber-green/10',
    border: 'border-cyber-green/30',
    shadow: 'shadow-glow-green',
    textClass: 'text-cyber-green glow-text-green',
    label: 'Safe Orbit',
    icon: CheckCircle,
    bannerBg: 'bg-cyber-green/10',
    scoreColor: '#00ff66',
  },
  MEDIUM: {
    color: '#ffdd00',
    tailwind: 'cyber-yellow',
    bg: 'bg-yellow-500/10',
    border: 'border-yellow-500/30',
    shadow: '',
    textClass: 'text-yellow-400',
    label: 'Monitor Orbit',
    icon: Info,
    bannerBg: 'bg-yellow-500/10',
    scoreColor: '#ffdd00',
  },
  HIGH: {
    color: '#ff9900',
    tailwind: 'cyber-orange',
    bg: 'bg-orange-500/10',
    border: 'border-orange-500/30',
    shadow: '',
    textClass: 'text-orange-400',
    label: 'Collision Warning',
    icon: AlertTriangle,
    bannerBg: 'bg-orange-500/10',
    scoreColor: '#ff9900',
  },
  CRITICAL: {
    color: '#ff0055',
    tailwind: 'cyber-red',
    bg: 'bg-cyber-red/10',
    border: 'border-cyber-red/30',
    shadow: 'shadow-glow-red',
    textClass: 'text-cyber-red glow-text-red',
    label: 'Immediate Action Required',
    icon: XCircle,
    bannerBg: 'bg-cyber-red/10',
    scoreColor: '#ff0055',
  },
} as const;

const STATUS_CONFIG = {
  SAFE: { label: 'SAFE', color: '#00ff66', class: 'text-cyber-green' },
  MONITOR: { label: 'MONITOR', color: '#ffdd00', class: 'text-yellow-400' },
  WARNING: { label: 'WARNING', color: '#ff9900', class: 'text-orange-400' },
  IMMEDIATE_ACTION_REQUIRED: { label: 'IMMEDIATE ACTION', color: '#ff0055', class: 'text-cyber-red glow-text-red' },
};

// ─── Preset scenarios ─────────────────────────────────────────────────────────

const PRESETS = [
  { label: 'ISS Orbit', altitude: '420', inclination: '51.6', eccentricity: '0.0005', mission_duration: '1', relative_velocity: '7.66' },
  { label: 'Sun-Sync LEO', altitude: '550', inclination: '97.6', eccentricity: '0.001', mission_duration: '5', relative_velocity: '7.59' },
  { label: 'MEO Debris Zone', altitude: '1200', inclination: '87.9', eccentricity: '0.002', mission_duration: '10', relative_velocity: '6.9' },
  { label: 'High Inclination', altitude: '800', inclination: '98.7', eccentricity: '0.0013', mission_duration: '7', relative_velocity: '7.45' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

/** Animated arc-based risk gauge */
/** Premium animated safety score gauge */
const SafetyScoreGauge: React.FC<{ score: number; riskLevel: keyof typeof RISK_CONFIG; safetyStatus?: string }> = ({ score, riskLevel, safetyStatus }) => {
  const clampedScore = Math.max(0, Math.min(100, score));
  const [displayScore, setDisplayScore] = useState(0);

  // Count-up animation on value change
  useEffect(() => {
    let start = 0;
    const duration = 1200; // ms
    const increment = clampedScore / (duration / 16); // ~60fps
    
    const timer = setInterval(() => {
      start += increment;
      if (start >= clampedScore) {
        setDisplayScore(clampedScore);
        clearInterval(timer);
      } else {
        setDisplayScore(Math.floor(start));
      }
    }, 16);

    return () => clearInterval(timer);
  }, [clampedScore]);

  // Determine safety level color coding and labels
  let statusColor = '#ff0055'; // red
  let statusText = 'CRITICAL HAZARD - EVADE';
  let shadowClass = 'shadow-glow-red';
  let textClass = 'text-cyber-red glow-text-red';

  if (clampedScore >= 80) {
    statusColor = '#00ff66'; // green
    statusText = 'OPTIMAL ORBIT STABILITY';
    shadowClass = 'shadow-glow-green';
    textClass = 'text-cyber-green glow-text-green';
  } else if (clampedScore >= 50) {
    statusColor = '#ffdd00'; // yellow
    statusText = 'MODERATE SAFETY MARGIN';
    shadowClass = '';
    textClass = 'text-yellow-400';
  } else if (clampedScore >= 20) {
    statusColor = '#ff9900'; // orange
    statusText = 'ELEVATED COLLISION RISK';
    shadowClass = '';
    textClass = 'text-orange-400';
  }

  if (safetyStatus) {
    statusText = `STATUS: ${safetyStatus.toUpperCase()}`;
    if (safetyStatus === 'Excellent' || safetyStatus === 'Safe') {
      statusColor = '#00ff66';
      shadowClass = 'shadow-glow-green';
      textClass = 'text-cyber-green glow-text-green';
    } else if (safetyStatus === 'Moderate Risk') {
      statusColor = '#ffdd00';
      shadowClass = '';
      textClass = 'text-yellow-400';
    } else if (safetyStatus === 'High Risk') {
      statusColor = '#ff9900';
      shadowClass = '';
      textClass = 'text-orange-400';
    } else {
      statusColor = '#ff0055';
      shadowClass = 'shadow-glow-red';
      textClass = 'text-cyber-red glow-text-red';
    }
  }

  const radius = 70;
  const strokeWidth = 10;
  const circumference = 2 * Math.PI * radius; // ~439.8
  const strokeLength = circumference * 0.75; // 270 deg arc
  const strokeOffset = strokeLength - (displayScore / 100) * strokeLength;

  return (
    <div className="relative flex flex-col items-center p-4">
      <svg viewBox="0 0 200 200" className="w-full max-w-[240px]" style={{ overflow: 'visible' }}>
        <defs>
          <linearGradient id="safety-grad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ff0055" />
            <stop offset="50%" stopColor="#ff9900" />
            <stop offset="100%" stopColor="#00ff66" />
          </linearGradient>
        </defs>

        {/* Outer subtle ring */}
        <circle
          cx="100" cy="100" r={radius + 12}
          fill="none" stroke="rgba(15, 23, 42, 0.6)" strokeWidth="1"
        />

        {/* Dynamic colored progress track backing */}
        <circle
          cx="100" cy="100" r={radius}
          fill="none" stroke="rgba(30, 41, 59, 0.4)" strokeWidth={strokeWidth}
          strokeDasharray={`${strokeLength} ${circumference}`}
          strokeLinecap="round"
          transform="rotate(135 100 100)"
        />

        {/* Glowing active safety arc */}
        <motion.circle
          cx="100" cy="100" r={radius}
          fill="none"
          stroke="url(#safety-grad)"
          strokeWidth={strokeWidth}
          strokeDasharray={`${strokeLength} ${circumference}`}
          strokeDashoffset={strokeOffset}
          strokeLinecap="round"
          transform="rotate(135 100 100)"
          style={{ filter: `drop-shadow(0 0 5px ${statusColor}40)` }}
        />

        {/* Outer radial ticks */}
        {Array.from({ length: 9 }).map((_, i) => {
          const angle = 135 + (i * 270) / 8;
          const rad = (angle * Math.PI) / 180;
          const x1 = 100 + (radius + 8) * Math.cos(rad);
          const y1 = 100 + (radius + 8) * Math.sin(rad);
          const x2 = 100 + (radius + 14) * Math.cos(rad);
          const y2 = 100 + (radius + 14) * Math.sin(rad);
          const isPassed = (i * 12.5) <= displayScore;
          return (
            <line
              key={i} x1={x1} y1={y1} x2={x2} y2={y2}
              stroke={isPassed ? statusColor : 'rgba(51, 65, 85, 0.4)'}
              strokeWidth={isPassed ? "2" : "1"}
              style={{ transition: 'stroke 0.4s ease, stroke-width 0.4s ease' }}
            />
          );
        })}

        {/* Center container */}
        <circle
          cx="100" cy="100" r={radius - 12}
          fill="rgba(11, 15, 25, 0.85)"
          stroke="rgba(0, 240, 255, 0.05)"
          strokeWidth="1"
          style={{ filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.5))' }}
        />

        {/* Score Readout */}
        <text
          x="100" y="105" textAnchor="middle"
          fill={statusColor} fontSize="34"
          fontFamily="JetBrains Mono, monospace" fontWeight="900"
          style={{ filter: `drop-shadow(0 0 6px ${statusColor}70)`, transition: 'fill 0.4s ease' }}
        >
          {displayScore}%
        </text>

        {/* Label */}
        <text
          x="100" y="125" textAnchor="middle"
          fill="#94a3b8" fontSize="8"
          fontFamily="JetBrains Mono, monospace" letterSpacing="2"
        >
          SAFETY INDEX
        </text>

        {/* Target overlay indicator */}
        <circle
          cx="100" cy="100" r={radius - 24}
          fill="none"
          stroke={`${statusColor}20`}
          strokeWidth="1"
          strokeDasharray="4 6"
          className="animate-pulse"
        />
      </svg>

      {/* Safety status label block */}
      <div className={`mt-2 px-4 py-1.5 bg-slate-950/80 rounded border border-slate-800/80 flex flex-col items-center justify-center ${shadowClass}`}>
        <span className={`text-[10px] font-bold font-mono tracking-widest uppercase ${textClass}`}>
          {statusText}
        </span>
        <span className="text-[7px] font-mono text-gray-500 uppercase mt-0.5">
          Level: {riskLevel}
        </span>
      </div>
    </div>
  );
};

/** Probability meter bar */
const ProbabilityMeter: React.FC<{ probability: number }> = ({ probability }) => {
  const pct = Math.min(100, probability * 100);
  const color = pct < 1 ? '#00ff66' : pct < 3 ? '#ffdd00' : pct < 7 ? '#ff9900' : '#ff0055';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[10px] font-mono text-gray-400">
        <span className="uppercase tracking-wider">Collision Probability</span>
        <span className="font-bold" style={{ color }}>{(probability * 100).toFixed(4)}%</span>
      </div>
      <div className="relative h-3 bg-slate-800/80 rounded-full overflow-hidden border border-slate-700/50">
        <motion.div
          className="h-full rounded-full"
          style={{ background: `linear-gradient(90deg, ${color}80, ${color})`, boxShadow: `0 0 8px ${color}60` }}
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(pct, 0.5)}%` }}
          transition={{ duration: 1.0, ease: 'easeOut' }}
        />
        {/* Threshold markers */}
        {[1, 3, 7].map(t => (
          <div key={t} className="absolute top-0 h-full w-px bg-slate-600/60" style={{ left: `${t}%` }} />
        ))}
      </div>
      <div className="flex justify-between text-[8px] font-mono text-gray-600">
        <span>0%</span>
        <span className="text-cyber-green/50">1%</span>
        <span className="text-yellow-500/50">3%</span>
        <span className="text-orange-500/50">7%</span>
        <span>100%</span>
      </div>
    </div>
  );
};

/** Debris density bar chart  */
const DensityChart: React.FC<{ density: number }> = ({ density }) => {
  const maxDensity = 500;
  const zones = [
    { label: 'Safe', max: 50, color: '#00ff66' },
    { label: 'Elevated', max: 150, color: '#ffdd00' },
    { label: 'High', max: 300, color: '#ff9900' },
    { label: 'Critical', max: 500, color: '#ff0055' },
  ];

  const clampedDensity = Math.min(density, maxDensity);
  const activeZone = zones.find(z => density <= z.max) || zones[zones.length - 1];

  const bars = Array.from({ length: 30 }, (_, i) => {
    const threshold = ((i + 1) / 30) * maxDensity;
    const isActive = threshold <= clampedDensity;
    const zoneColor = zones.find(z => threshold <= z.max)?.color || '#ff0055';
    return { isActive, zoneColor };
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[10px] font-mono text-gray-400">
        <span className="uppercase tracking-wider">Small Debris Density</span>
        <span className="font-bold" style={{ color: activeZone.color }}>
          {density.toFixed(1)} <span className="text-gray-500 font-normal">obj/km³</span>
        </span>
      </div>

      {/* Segmented bar */}
      <div className="flex items-end gap-0.5 h-8">
        {bars.map((bar, i) => (
          <motion.div
            key={i}
            className="flex-1 rounded-sm"
            style={{
              background: bar.isActive ? bar.zoneColor : 'rgba(51,65,85,0.4)',
              boxShadow: bar.isActive ? `0 0 4px ${bar.zoneColor}40` : 'none',
            }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: bar.isActive ? 1 : 0.3 }}
            transition={{ duration: 0.5, delay: i * 0.02, ease: 'easeOut' }}
          />
        ))}
      </div>

      <div className="flex justify-between text-[8px] font-mono text-gray-600">
        {zones.map(z => (
          <span key={z.label} style={{ color: z.color + '80' }}>{z.label} ≤{z.max}</span>
        ))}
      </div>
    </div>
  );
};

/** Warning banner for HIGH/CRITICAL */
const WarningBanner: React.FC<{ riskLevel: keyof typeof RISK_CONFIG; collisionStatus: string }> = ({ riskLevel, collisionStatus }) => {
  const config = RISK_CONFIG[riskLevel];
  const statusConfig = STATUS_CONFIG[collisionStatus as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.SAFE;
  const Icon = config.icon;

  if (riskLevel === 'LOW' || riskLevel === 'MEDIUM') return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className={`relative rounded-lg border p-3 overflow-hidden ${config.border} ${riskLevel === 'CRITICAL' ? 'blink-border-red' : ''}`}
      style={{ background: `${config.color}10` }}
    >
      <div className="scanlines absolute inset-0 pointer-events-none opacity-30" />
      <div className="relative flex items-center gap-3">
        <Icon className={`w-5 h-5 flex-shrink-0 ${riskLevel === 'CRITICAL' ? 'blink-text' : ''}`} style={{ color: config.color }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-widest uppercase" style={{ color: config.color }}>
              ⚠ COLLISION {statusConfig.label}
            </span>
            <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${config.border}`} style={{ color: config.color }}>
              {riskLevel}
            </span>
          </div>
          <p className="text-[9px] font-mono text-gray-400 mt-0.5">
            {riskLevel === 'CRITICAL'
              ? 'Immediate evasive maneuver required. Contact mission control.'
              : 'Elevated debris environment detected. Continuous monitoring recommended.'}
          </p>
        </div>
      </div>
    </motion.div>
  );
};

/** Input field component */
const FormField: React.FC<{
  id: string; label: string; unit: string; value: string; placeholder: string;
  optional?: boolean; onChange: (v: string) => void;
}> = ({ id, label, unit, value, placeholder, optional, onChange }) => (
  <div className="flex flex-col gap-1">
    <label htmlFor={id} className="text-[9px] font-mono uppercase tracking-wider text-gray-400 flex items-center gap-1">
      {label}
      {optional && <span className="text-gray-600">(optional)</span>}
    </label>
    <div className="relative">
      <input
        id={id}
        type="number"
        step="any"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-slate-900/80 border border-slate-700/60 rounded px-3 py-2 text-sm font-mono text-slate-100
                   placeholder-slate-600 focus:outline-none focus:border-cyber-blue/60 focus:shadow-glow-blue
                   transition-all duration-200 pr-14"
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-mono text-gray-500">{unit}</span>
    </div>
  </div>
);

// ─── Main component ───────────────────────────────────────────────────────────

interface SpaceDebrisIntelModuleProps {
  satellites?: any[];
  onThreatDetected?: (threatData: any) => void;
}

export const SpaceDebrisIntelModule: React.FC<SpaceDebrisIntelModuleProps> = ({ satellites = [], onThreatDetected }) => {
  const [form, setForm] = useState<DebrisFormData>({
    altitude: '',
    inclination: '',
    eccentricity: '',
    mission_duration: '',
    relative_velocity: '',
  });

  const [prediction, setPrediction] = useState<DebrisPrediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workerStatus, setWorkerStatus] = useState<'unknown' | 'ready' | 'loading'>('unknown');
  const [selectedSatelliteId, setSelectedSatelliteId] = useState<string>('');
  const [transferring, setTransferring] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  // ── Auto-select first satellite ──
  useEffect(() => {
    if (satellites && satellites.length > 0 && !selectedSatelliteId) {
      setSelectedSatelliteId(satellites[0].id);
    }
  }, [satellites, selectedSatelliteId]);

  // ── Check worker status on mount ──
  useEffect(() => {
    const checkStatus = async () => {
      try {
        const res = await fetch('/api/debris/status');
        const data = await res.json();
        setWorkerStatus(data.status === 'ready' ? 'ready' : 'loading');
      } catch {
        setWorkerStatus('loading');
      }
    };
    checkStatus();
    // Recheck every 5s until ready
    const interval = setInterval(async () => {
      if (workerStatus === 'ready') { clearInterval(interval); return; }
      await checkStatus();
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const setField = (field: keyof DebrisFormData) => (value: string) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const applyPreset = (preset: typeof PRESETS[0]) => {
    setForm({
      altitude: preset.altitude,
      inclination: preset.inclination,
      eccentricity: preset.eccentricity,
      mission_duration: preset.mission_duration,
      relative_velocity: preset.relative_velocity,
    });
    
    // Auto-select a logical satellite match if available in the database
    if (satellites && satellites.length > 0) {
      let match = null;
      if (preset.label === 'ISS Orbit') {
        match = satellites.find(s => s.name.toLowerCase().includes('iss'));
      } else if (preset.label === 'Sun-Sync LEO') {
        match = satellites.find(s => s.name.toLowerCase().includes('sentinel'));
      } else if (preset.label === 'MEO Debris Zone') {
        match = satellites.find(s => s.name.toLowerCase().includes('hubble'));
      } else if (preset.label === 'High Inclination') {
        match = satellites.find(s => s.name.toLowerCase().includes('starlink'));
      }
      if (match) {
        setSelectedSatelliteId(match.id);
      }
    }

    setPrediction(null);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setTransferring(false);

    try {
      const body: Record<string, number | undefined> = {
        altitude: parseFloat(form.altitude),
        inclination: parseFloat(form.inclination),
        eccentricity: parseFloat(form.eccentricity),
        mission_duration: parseFloat(form.mission_duration),
      };
      if (form.relative_velocity.trim()) {
        body.relative_velocity = parseFloat(form.relative_velocity);
      }

      const res = await fetch('/api/debris/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        const msg = data.details?.join('; ') || data.error || 'Prediction failed';
        throw new Error(msg);
      }
      const predictionResult = data as DebrisPrediction;
      setPrediction(predictionResult);

      // Scroll to results
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);

      // Trigger threat transfer if risk is HIGH or CRITICAL
      if (
        onThreatDetected &&
        (predictionResult.risk_level === 'HIGH' || predictionResult.risk_level === 'CRITICAL')
      ) {
        const activeSat = satellites?.find(s => s.id === selectedSatelliteId) || satellites?.[0];
        
        const payload = {
          satellite_id: activeSat?.id || 'sat-5',
          satellite_name: activeSat?.name || 'Sentinel-2A',
          threat_object_name: `Space Debris ${Math.floor(10000 + Math.random() * 90000)}`,
          threat_object_type: 'Rocket Fragment',
          est_mass: '120 ± 25 kg',
          distance_km: predictionResult.small_debris_density > 150 ? 0.08 : 0.12,
          probability: predictionResult.collision_probability,
          relative_velocity: parseFloat(form.relative_velocity) || 13.8,
          risk_level: predictionResult.risk_level,
        };

        // First wait 5 seconds showing the regular results on that tab
        setTimeout(async () => {
          // Start countdown transmission overlay
          setTransferring(true);

          try {
            // Register custom conjunction in database
            const createRes = await fetch('/api/cortex/conjunction/create-custom', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            const dbConj = await createRes.json();
            
            setTimeout(() => {
              onThreatDetected({ conjunction: dbConj });
              setTransferring(false);
            }, 3000);
          } catch (err) {
            console.error('Failed to register custom threat in database:', err);
            // Fallback to local mock details if API fails
            setTimeout(() => {
              onThreatDetected({ conjunction: { ...payload, id: `debris-threat-${Date.now()}`, _id: `debris-threat-${Date.now()}`, cdm_id: 'CDM-2026-08492', status: 'active' } });
              setTransferring(false);
            }, 3000);
          }
        }, 5000);
      }
    } catch (err: any) {
      setError(err.message || 'Unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setForm({ altitude: '', inclination: '', eccentricity: '', mission_duration: '', relative_velocity: '' } as any);
    setPrediction(null);
    setError(null);
    setTransferring(false);
    if (satellites && satellites.length > 0) {
      setSelectedSatelliteId(satellites[0].id);
    }
  };

  const riskConfig = prediction ? RISK_CONFIG[prediction.risk_level] : null;

  return (
    <div className="flex flex-col min-h-screen bg-space-950 text-gray-100 overflow-x-hidden">
      {/* ── Header ── */}
      <div className="glass-panel-neon border-b border-slate-800/80 p-4 px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-cyber-blue/10 border border-cyber-blue/30 p-2 rounded-lg shadow-glow-blue">
              <ShieldAlert className="w-5 h-5 text-cyber-blue animate-pulse" />
            </div>
            <div>
              <h1 className="text-sm font-black tracking-widest font-mono text-slate-100 uppercase">
                Space Debris Intelligence
              </h1>
              <p className="text-[9px] font-mono text-gray-500 tracking-wider">
                ML-POWERED ORBITAL RISK ASSESSMENT SYSTEM
              </p>
            </div>
          </div>

          {/* Worker status indicator */}
          <div className={`flex items-center gap-2 text-[9px] font-mono px-3 py-1.5 rounded border ${
            workerStatus === 'ready'
              ? 'border-cyber-green/30 bg-cyber-green/5 text-cyber-green'
              : 'border-yellow-500/30 bg-yellow-500/5 text-yellow-400'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${
              workerStatus === 'ready' ? 'bg-cyber-green shadow-glow-green' : 'bg-yellow-400 animate-pulse'
            }`} />
            {workerStatus === 'ready' ? 'MODELS READY' : 'MODELS LOADING…'}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto w-full p-6 space-y-6">

        {/* ── Worker loading notice ── */}
        <AnimatePresence>
          {workerStatus === 'loading' && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="glass-panel border border-yellow-500/20 rounded-lg p-3 flex items-center gap-3 text-[10px] font-mono"
            >
              <Loader2 className="w-4 h-4 text-yellow-400 animate-spin flex-shrink-0" />
              <span className="text-yellow-300">
                ML models are initialising (large ensemble — may take 30–60 s on first load). Predictions will be available shortly.
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

          {/* ── LEFT: Input Panel ── */}
          <div className="space-y-4">
            {/* Preset scenarios */}
            <div className="glass-panel rounded-xl p-4 border border-slate-800/60">
              <p className="text-[9px] font-mono uppercase tracking-widest text-gray-500 mb-3">Quick Presets</p>
              <div className="grid grid-cols-2 gap-2">
                {PRESETS.map(preset => (
                  <button
                    key={preset.label}
                    onClick={() => applyPreset(preset)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded border border-slate-700/50 bg-slate-900/60
                               hover:border-cyber-blue/40 hover:bg-cyber-blue/5 transition-all duration-200
                               text-[9px] font-mono text-gray-400 hover:text-cyber-blue text-left"
                  >
                    <Target className="w-3 h-3 flex-shrink-0" />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Input form */}
            <div className="glass-panel rounded-xl p-5 border border-slate-800/60">
              <div className="flex items-center gap-2 mb-4">
                <Activity className="w-4 h-4 text-cyber-blue" />
                <h2 className="text-[10px] font-mono uppercase tracking-widest text-gray-300">Orbital Parameters</h2>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Spacecraft Selector */}
                  <div className="flex flex-col gap-1 sm:col-span-2 text-left">
                    <label htmlFor="debris-satellite" className="text-[9px] font-mono uppercase tracking-wider text-gray-400">
                      Spacecraft under Threat Analysis
                    </label>
                    <select
                      id="debris-satellite"
                      value={selectedSatelliteId}
                      onChange={e => setSelectedSatelliteId(e.target.value)}
                      className="w-full bg-slate-900/80 border border-slate-700/60 rounded px-3 py-2 text-xs font-mono text-slate-100
                                 focus:outline-none focus:border-cyber-blue/60 focus:shadow-glow-blue transition-all duration-200"
                    >
                      {satellites.length === 0 ? (
                        <option value="">Sentinel-2A (Default)</option>
                      ) : (
                        satellites.map(s => (
                          <option key={s.id} value={s.id}>
                            {s.name} (NORAD: {s.norad_id})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <FormField
                    id="debris-altitude"
                    label="Altitude" unit="km"
                    value={form.altitude} placeholder="e.g. 550"
                    onChange={setField('altitude')}
                  />
                  <FormField
                    id="debris-inclination"
                    label="Inclination" unit="deg"
                    value={form.inclination} placeholder="e.g. 97.6"
                    onChange={setField('inclination')}
                  />
                  <FormField
                    id="debris-eccentricity"
                    label="Eccentricity" unit="0–1"
                    value={form.eccentricity} placeholder="e.g. 0.001"
                    onChange={setField('eccentricity')}
                  />
                  <FormField
                    id="debris-duration"
                    label="Mission Duration" unit="yrs"
                    value={form.mission_duration} placeholder="e.g. 5"
                    onChange={setField('mission_duration')}
                  />
                  <FormField
                    id="debris-velocity"
                    label="Relative Velocity" unit="km/s"
                    value={form.relative_velocity} placeholder="e.g. 7.6"
                    optional
                    onChange={setField('relative_velocity')}
                  />
                </div>

                {/* Error display */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-cyber-red/10 border border-cyber-red/30 rounded p-2.5 text-[9px] font-mono text-cyber-red"
                    >
                      ⚠ {error}
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={loading || workerStatus === 'loading'}
                    className="flex-1 flex items-center justify-center gap-2 bg-cyber-blue/15 hover:bg-cyber-blue/25
                               border border-cyber-blue/40 hover:border-cyber-blue/70 text-cyber-blue font-bold
                               font-mono text-[10px] uppercase tracking-widest py-2.5 rounded transition-all duration-200
                               shadow-glow-blue disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <><Loader2 className="w-3.5 h-3.5 animate-spin" /> ANALYSING…</>
                    ) : (
                      <><Send className="w-3.5 h-3.5" /> RUN PREDICTION</>
                    )}
                  </button>

                  {(prediction || error) && (
                    <button
                      type="button"
                      onClick={handleReset}
                      className="flex items-center gap-1 px-3 py-2.5 rounded border border-slate-700/50 bg-slate-900/60
                                 hover:border-slate-600 text-gray-500 hover:text-gray-300 transition-all duration-200"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Model-Optimized Safe Configuration Card */}
            <div className="glass-panel rounded-xl p-5 border border-slate-800/60 bg-gradient-to-br from-slate-950 via-slate-900 to-cyber-blue/5">
              <div className="flex items-center gap-2 mb-3">
                <div className="bg-cyber-green/10 border border-cyber-green/30 p-1.5 rounded-lg">
                  <Zap className="w-3.5 h-3.5 text-cyber-green" />
                </div>
                <h2 className="text-[10px] font-mono uppercase tracking-widest text-slate-200">
                  Model-Optimized Configuration
                </h2>
              </div>
              <p className="text-[9px] font-mono text-gray-500 mb-4 leading-relaxed">
                Based on ML grid-search optimization, these inputs yield the maximum possible safety score (**54%**, MEDIUM risk) by minimizing spatial density exposure and collision risk.
              </p>
              
              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono mb-4">
                <div className="bg-slate-900/80 border border-slate-800/60 rounded p-2">
                  <p className="text-[8px] text-gray-600 uppercase">Duration</p>
                  <p className="font-bold text-cyber-green">1 Year</p>
                  <p className="text-[7px] text-gray-500 mt-0.5">Minimizes time in space</p>
                </div>
                <div className="bg-slate-900/80 border border-slate-800/60 rounded p-2">
                  <p className="text-[8px] text-gray-600 uppercase">Altitude</p>
                  <p className="font-bold text-cyber-green">500 km</p>
                  <p className="text-[7px] text-gray-500 mt-0.5">Avoids peak LEO density</p>
                </div>
                <div className="bg-slate-900/80 border border-slate-800/60 rounded p-2">
                  <p className="text-[8px] text-gray-600 uppercase">Inclination</p>
                  <p className="font-bold text-cyber-green">0.0°</p>
                  <p className="text-[7px] text-gray-500 mt-0.5">Equatorial low-debris path</p>
                </div>
                <div className="bg-slate-900/80 border border-slate-800/60 rounded p-2">
                  <p className="text-[8px] text-gray-600 uppercase">Eccentricity</p>
                  <p className="font-bold text-cyber-green">0.05</p>
                  <p className="text-[7px] text-gray-500 mt-0.5">Moderate elliptical sweep</p>
                </div>
                <div className="col-span-2 bg-slate-900/80 border border-slate-800/60 rounded p-2 flex items-center justify-between">
                  <div>
                    <p className="text-[8px] text-gray-600 uppercase">Relative Velocity</p>
                    <p className="font-bold text-cyber-green">15.0 km/s</p>
                  </div>
                  <span className="text-[8px] text-cyber-blue/70 bg-cyber-blue/10 border border-cyber-blue/20 px-1.5 py-0.5 rounded uppercase">Optimized</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => applyPreset({
                  label: 'Optimal Safe Orbit',
                  altitude: '500',
                  inclination: '0',
                  eccentricity: '0.05',
                  mission_duration: '1',
                  relative_velocity: '15'
                })}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded bg-cyber-green/10 hover:bg-cyber-green/20
                           border border-cyber-green/30 hover:border-cyber-green/50 text-cyber-green font-mono text-[9px] uppercase tracking-wider
                           transition-all duration-200"
              >
                <Target className="w-3.5 h-3.5" /> Apply Optimized Parameters
              </button>
            </div>

            {/* Model info card */}
            <div className="glass-panel rounded-xl p-4 border border-slate-800/60">
              <p className="text-[9px] font-mono uppercase tracking-widest text-gray-500 mb-2">Model Information</p>
              <div className="space-y-1.5 text-[9px] font-mono text-gray-500">
                {[
                  ['Risk Classifier', 'risk_classifier.pkl', 'Predicts LOW / MEDIUM / HIGH / CRITICAL'],
                  ['Collision Regressor', 'collision_regressor.pkl', 'Estimates collision probability (0–1)'],
                  ['Density Regressor', 'density_regressor.pkl', 'Estimates small debris density (obj/km³)'],
                  ['Feature Scaler', 'scaler.pkl', 'Standard scaler for feature normalisation'],
                ].map(([name, file, desc]) => (
                  <div key={name} className="flex items-start gap-2">
                    <ChevronRight className="w-3 h-3 text-cyber-blue/50 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="text-slate-400">{name}</span>
                      <span className="text-slate-600 mx-1">·</span>
                      <span className="text-cyber-blue/60">{file}</span>
                      <p className="text-gray-600">{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── RIGHT: Results Panel ── */}
          <div ref={resultsRef}>
            <AnimatePresence mode="wait">
              {!prediction && !loading && (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="glass-panel rounded-xl border border-slate-800/40 flex flex-col items-center justify-center p-16 text-center h-full min-h-[400px]"
                >
                  <div className="bg-slate-800/40 rounded-full p-5 mb-4">
                    <BarChart3 className="w-10 h-10 text-slate-600" />
                  </div>
                  <p className="text-sm font-mono text-gray-500 mb-1">No prediction yet</p>
                  <p className="text-[10px] font-mono text-gray-600">
                    Enter orbital parameters and click<br />RUN PREDICTION to analyse the debris risk.
                  </p>
                </motion.div>
              )}

              {loading && (
                <motion.div
                  key="loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="glass-panel rounded-xl border border-cyber-blue/20 flex flex-col items-center justify-center p-16 text-center h-full min-h-[400px]"
                >
                  <div className="relative mb-6">
                    <div className="w-16 h-16 rounded-full border-2 border-cyber-blue/20 animate-pulse-slow" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-8 h-8 text-cyber-blue animate-spin" />
                    </div>
                  </div>
                  <p className="text-sm font-mono text-cyber-blue glow-text-blue mb-1">RUNNING ML INFERENCE</p>
                  <p className="text-[10px] font-mono text-gray-500">Classifying risk · estimating probability · computing density…</p>
                </motion.div>
              )}

              {prediction && !loading && riskConfig && (
                <motion.div
                  key="results"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.4 }}
                  className="space-y-4"
                >
                  {/* Warning Banner */}
                  <WarningBanner riskLevel={prediction.risk_level} collisionStatus={prediction.collision_status} />

                  {/* Safety Score Meter + Status */}
                  <div className={`glass-panel rounded-xl p-5 border ${riskConfig.border}`}>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[9px] font-mono uppercase tracking-widest text-gray-500">Safety Assessment</p>
                      <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded border ${riskConfig.border} ${riskConfig.textClass}`}>
                        {prediction.risk_level}
                      </span>
                    </div>
                    <SafetyScoreGauge score={prediction.safety_score !== undefined ? prediction.safety_score : (100 - prediction.risk_score)} riskLevel={prediction.risk_level} safetyStatus={prediction.safety_status} />
                  </div>

                  {/* Metrics */}
                  <div className="glass-panel rounded-xl p-5 border border-slate-800/60 space-y-4">
                    <p className="text-[9px] font-mono uppercase tracking-widest text-gray-500">Metrics</p>
                    <ProbabilityMeter probability={prediction.collision_probability} />
                    <div className="border-t border-slate-800/60 pt-4">
                      <DensityChart density={prediction.small_debris_density} />
                    </div>
                  </div>

                  {/* Summary Card */}
                  <div className="glass-panel rounded-xl p-5 border border-slate-800/60">
                    <p className="text-[9px] font-mono uppercase tracking-widest text-gray-500 mb-3">Prediction Summary</p>
                    <div className="grid grid-cols-2 gap-3 text-[10px] font-mono">
                      {[
                        { label: 'Risk Level', value: prediction.risk_level, color: riskConfig.color },
                        {
                          label: 'Collision Status',
                          value: STATUS_CONFIG[prediction.collision_status]?.label || prediction.collision_status,
                          color: STATUS_CONFIG[prediction.collision_status]?.color || '#fff'
                        },
                        {
                          label: 'Safety Status',
                          value: prediction.safety_status || 'N/A',
                          color: prediction.safety_status === 'Excellent' || prediction.safety_status === 'Safe' ? '#00ff66' :
                                 prediction.safety_status === 'Moderate Risk' ? '#ffdd00' :
                                 prediction.safety_status === 'High Risk' ? '#ff9900' : '#ff0055'
                        },
                        { label: 'Safety Score', value: `${prediction.safety_score !== undefined ? prediction.safety_score : (100 - prediction.risk_score)}%`, color: riskConfig.color },
                        {
                          label: 'Collision Prob.',
                          value: `${(prediction.collision_probability * 100).toFixed(4)}%`,
                          color: '#00f0ff'
                        },
                        {
                          label: 'Debris Density',
                          value: `${prediction.small_debris_density.toFixed(2)} /km³`,
                          color: '#00f0ff'
                        },
                        { label: 'Inference Time', value: `${prediction.inference_time_ms} ms`, color: '#6b7280' },
                      ].map(({ label, value, color }) => (
                        <div key={label} className="bg-slate-900/60 rounded p-2.5 border border-slate-800/60">
                          <p className="text-[8px] text-gray-600 uppercase tracking-wider mb-0.5">{label}</p>
                          <p className="font-bold" style={{ color }}>{value}</p>
                        </div>
                      ))}
                    </div>

                    {/* Input echo */}
                    <div className="mt-3 pt-3 border-t border-slate-800/60">
                      <p className="text-[8px] font-mono text-gray-600 uppercase tracking-wider mb-2">Input Parameters</p>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(prediction.input).map(([k, v]) => (
                          <span key={k} className="text-[8px] font-mono bg-slate-900/60 border border-slate-700/50 rounded px-2 py-1 text-gray-500">
                            <span className="text-gray-600">{k.replace(/_/g, ' ')}: </span>
                            <span className="text-cyber-blue/70">{v}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Run again button */}
                  <button
                    onClick={() => { setPrediction(null); setError(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded border border-slate-700/50
                               bg-slate-900/60 hover:bg-slate-800/60 text-gray-500 hover:text-gray-300
                               text-[9px] font-mono uppercase tracking-wider transition-all duration-200"
                  >
                    <RefreshCw className="w-3 h-3" /> New Prediction
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      {/* ── Transferring Overlay Modal ── */}
      <AnimatePresence>
        {transferring && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6 text-left"
          >
            <div className="glass-panel border-2 border-cyber-red/50 shadow-glow-red rounded-xl p-8 max-w-sm w-full text-center relative overflow-hidden">
              <div className="scanlines absolute inset-0 pointer-events-none opacity-30" />
              <div className="absolute top-0 left-0 w-full h-1 bg-cyber-red animate-pulse" />
              
              <AlertTriangle className="w-14 h-14 text-cyber-red mx-auto mb-4 animate-bounce" />
              
              <h2 className="text-sm font-black tracking-widest font-mono text-cyber-red uppercase mb-2 animate-pulse">
                CRITICAL SECTION
              </h2>
              
              <p className="text-[10px] font-mono text-slate-300 mb-6 leading-relaxed">
                Critical Section Redirection Active: A potential collision event with risk level <strong className="text-cyber-red font-bold">{prediction?.risk_level}</strong> has been identified. Transmitting orbital vectors to the CORTEX autonomous decision workflow...
              </p>
              
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 text-cyber-red animate-spin" />
                <span className="text-[8px] font-mono text-gray-500 tracking-wider">
                  UPLINKING TO FLIGHT CONTROL...
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
