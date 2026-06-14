import React, { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Activity,
  CheckCircle2,
  Download,
  Layers,
  ShieldAlert,
  RefreshCw,
  Server,
  Clock,
  Terminal,
  Check,
  Workflow
} from 'lucide-react';

const EARTH_RADIUS = 2.0;
const ALTITUDE_LEO = 550.0;
const ORBIT_RADIUS = EARTH_RADIUS * (1.0 + ALTITUDE_LEO / 6371.0); // 2.1726 units
const INC = 53.0 * Math.PI / 180.0; // 53 degree inclination

interface SatelliteCandidate {
  id: string;
  name: string;
  visibilityOverlap: string;
  slewMargin: string;
  fuelBudget: number;
  taskConflict: string;
  score: number;
  status: string;
}

interface HexCell {
  id: string;
  score: number;
  status: 'uncovered_critical' | 'uncovered_standard' | 'covered';
  lat: number;
  lng: number;
}

interface LogLine {
  timestamp: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'critical' | 'process';
}

const INITIAL_CANDIDATES: SatelliteCandidate[] = [
  { id: 'SAT-01', name: 'CORTEX Sentinel-1', visibilityOverlap: '42%', slewMargin: '2.1°/s', fuelBudget: 89.2, taskConflict: 'LOW', score: 68, status: 'STANDBY' },
  { id: 'SAT-03', name: 'CORTEX Sentinel-3', visibilityOverlap: '67%', slewMargin: '4.8°/s', fuelBudget: 74.5, taskConflict: 'MEDIUM', score: 72, status: 'STANDBY' },
  { id: 'SAT-05', name: 'CORTEX Sentinel-5', visibilityOverlap: '94%', slewMargin: '1.2°/s', fuelBudget: 91.8, taskConflict: 'NONE', score: 96, status: 'STANDBY' },
  { id: 'SAT-06', name: 'CORTEX Sentinel-6', visibilityOverlap: '35%', slewMargin: '6.1°/s', fuelBudget: 42.1, taskConflict: 'HIGH', score: 45, status: 'STANDBY' }
];

const INITIAL_HEX_CELLS: HexCell[] = [
  { id: 'H3-88229', score: 0.96, status: 'uncovered_critical', lat: -12.1, lng: -60.5 },
  { id: 'H3-88230', score: 0.94, status: 'uncovered_critical', lat: -12.3, lng: -60.2 },
  { id: 'H3-88231', score: 0.92, status: 'uncovered_critical', lat: -11.9, lng: -60.8 },
  { id: 'H3-88232', score: 0.88, status: 'uncovered_critical', lat: -12.5, lng: -59.9 },
  { id: 'H3-88233', score: 0.85, status: 'uncovered_critical', lat: -11.7, lng: -61.1 },
  { id: 'H3-88234', score: 0.82, status: 'uncovered_critical', lat: -12.7, lng: -59.6 },
  { id: 'H3-88235', score: 0.68, status: 'uncovered_standard', lat: -13.0, lng: -60.0 },
  { id: 'H3-88236', score: 0.65, status: 'uncovered_standard', lat: -11.2, lng: -61.5 },
  { id: 'H3-88237', score: 0.61, status: 'uncovered_standard', lat: -13.2, lng: -59.3 },
  { id: 'H3-88238', score: 0.58, status: 'uncovered_standard', lat: -11.0, lng: -61.8 },
  { id: 'H3-88239', score: 0.55, status: 'uncovered_standard', lat: -13.5, lng: -60.5 },
  { id: 'H3-88240', score: 0.52, status: 'uncovered_standard', lat: -10.7, lng: -61.0 },
  { id: 'H3-88241', score: 0.48, status: 'uncovered_standard', lat: -13.7, lng: -59.0 },
  { id: 'H3-88242', score: 0.44, status: 'uncovered_standard', lat: -10.5, lng: -62.2 }
];

interface MissionHealingModuleProps {
  activeConjunction: any;
  satellites: any[];
  sharedCycleState: 'NORMAL' | 'DETECTION' | 'ANALYSIS' | 'DEBATE' | 'SANDBOX' | 'EXECUTION' | 'RESOLUTION' | 'REPLANNING' | 'APPROVAL' | 'READINESS';
  sharedCortexStatus: 'STANDBY' | 'ACTIVE' | 'EXECUTING' | 'REPLANNING';
  sharedManeuverCompleted: boolean;
  sharedFuelRemaining: number;
  sharedSelectedOptionId: string;
  onNavigate: (page: any) => void;
  isVisible?: boolean;
}

export const MissionHealingModule: React.FC<MissionHealingModuleProps> = ({
  activeConjunction,
  satellites,
  sharedCycleState,
  sharedCortexStatus,
  sharedManeuverCompleted,
  sharedFuelRemaining,
  sharedSelectedOptionId,
  onNavigate,
  isVisible
}) => {
  // Simulation states
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [simStep, setSimStep] = useState<number>(0); // 0 = Idle, 1 = Threat, 2 = CAM, 3 = GEM, 4 = Gap, 5 = Opt, 6 = Retasking, 7 = Resumed
  const [elapsed, setElapsed] = useState<number>(0);
  const [isCoordinatorFailed, setIsCoordinatorFailed] = useState<boolean>(false);
  const [coordinatorId, setCoordinatorId] = useState<string>('SAT-02');
  const [reElectionActive, setReElectionActive] = useState<boolean>(false);

  const simStepRef = useRef(simStep);
  const coordinatorIdRef = useRef(coordinatorId);
  useEffect(() => { simStepRef.current = simStep; }, [simStep]);
  useEffect(() => { coordinatorIdRef.current = coordinatorId; }, [coordinatorId]);

  // Payload terminal typewriter state
  const [gemText, setGemText] = useState<string>('{}');
  const [gemLatency, setGemLatency] = useState<string>('—');
  const [gapLatency, setGapLatency] = useState<string>('—');
  const [decisionTime, setDecisionTime] = useState<string>('—');
  const [coverageFill, setCoverageFill] = useState<string>('—');
  const [islDelay, setIslDelay] = useState<string>('—');

  // Interactive panels and feeds
  const [hexCells, setHexCells] = useState<HexCell[]>([]);
  const [candidates, setCandidates] = useState<SatelliteCandidate[]>(INITIAL_CANDIDATES);
  const [logLines, setLogLines] = useState<LogLine[]>([]);

  // DOM Refs
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const scrollTerminalRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const gapLabelRef = useRef<HTMLDivElement | null>(null);

  // ThreeJS Refs
  const sceneRef = useRef<THREE.Scene | null>(null);
  const satellitesGroupRef = useRef<THREE.Group | null>(null);
  const hexMeshesGroupRef = useRef<THREE.Group | null>(null);
  const islLineRef = useRef<THREE.Line | null>(null);
  const retaskingArcRef = useRef<THREE.Line | null>(null);
  const consensusLinesRef = useRef<Record<string, THREE.Line>>({});
  const satelliteMeshesRef = useRef<Record<string, THREE.Mesh>>({});

  // 7 Stages workflow nodes config
  const stages = [
    { label: 'CORTEX THREAT DETECTED', minStep: 1 },
    { label: 'CAM EXECUTED', minStep: 2 },
    { label: 'GEM BROADCAST', minStep: 3 },
    { label: 'GAP MAPPED', minStep: 4 },
    { label: 'REPLACEMENT SELECTED', minStep: 5 },
    { label: 'RETASKING ISSUED', minStep: 6 },
    { label: 'MISSION RESUMED / INTEGRATED', minStep: 7 }
  ];

  // Helper to format timestamps
  const getLogTimestamp = (t: number) => {
    return `T+${t.toFixed(1).toString().padStart(4, '0')}s`;
  };

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TRIGGER SIMULATION (LOCAL DEMO)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const triggerSimulation = () => {
    // Reset all states
    setIsRunning(true);
    setSimStep(1);
    setElapsed(0);
    setGemText('{}');
    setGemLatency('—');
    setGapLatency('—');
    setDecisionTime('—');
    setCoverageFill('—');
    setIslDelay('—');
    setHexCells([]);
    setCandidates(INITIAL_CANDIDATES.map(c => ({ ...c, status: 'STANDBY' })));
    
    // Clear log and push initial entry
    setLogLines([
      { timestamp: 'T+00.0s', message: `CORTEX: Threat Conjunction identified on ${activeConjunction?.satellite_name || 'SAT-04'} path.`, type: 'critical' }
    ]);
  };

  // Listen to external CORTEX state updates for cross-tab perfect connectivity
  useEffect(() => {
    if (activeConjunction) {
      const isPostBurn = activeConjunction.status === 'mitigated' || activeConjunction.status === 'resolved' || sharedManeuverCompleted;
      
      if (sharedCycleState === 'DETECTION') {
        // Stage 1: Threat detected - keep healing in standby (paused)
        setIsRunning(false);
        setSimStep(1);
        setElapsed(0);
        setGemText('{}');
        setHexCells([]);
        setCandidates(INITIAL_CANDIDATES.map(c => ({ ...c, status: 'STANDBY' })));
        setLogLines([
          { timestamp: 'T+00.0s', message: `CORTEX: Threat Conjunction alert active on ${activeConjunction.satellite_name || activeConjunction.satellite_a || 'SAT-04'} path. Relative Velocity: ${(activeConjunction.relative_velocity || 13.8).toFixed(1)} km/s.`, type: 'critical' }
        ]);
      } else if (sharedCycleState === 'ANALYSIS' || sharedCycleState === 'DEBATE' || sharedCycleState === 'SANDBOX') {
        // Stage 2-3+: Auto-start healing simulation when Cortex enters Stage 2-3 (ANALYSIS phase)
        if (!isRunning && simStep < 2) {
          setIsRunning(true);
          setSimStep(1);
          setElapsed(0);
          setGemText('{}');
          setHexCells([]);
          setCandidates(INITIAL_CANDIDATES.map(c => ({ ...c, status: 'STANDBY' })));
          setLogLines([
            { timestamp: 'T+00.0s', message: `CORTEX: Threat Conjunction alert active on ${activeConjunction.satellite_name || activeConjunction.satellite_a || 'SAT-04'} path. Relative Velocity: ${(activeConjunction.relative_velocity || 13.8).toFixed(1)} km/s.`, type: 'critical' }
          ]);
        }
      } else if (sharedCycleState === 'EXECUTION' && !isPostBurn) {
        // Stage 2: Burn active
        if (simStep < 2) {
          setSimStep(2);
          setIsRunning(true);
          setLogLines(l => {
            if (l.some(x => x.message.includes('Maneuver burn initiated') || x.message.includes('CAM Executed'))) return l;
            return [
              ...l,
              { timestamp: 'T+00.4s', message: `CAM Executed: Thrusters firing on ${activeConjunction.satellite_name || activeConjunction.satellite_a || 'SAT-04'} to achieve miss clearance.`, type: 'warning' }
            ];
          });
        }
      } else if (isPostBurn) {
        // Stages 3-7: Trigger recovery sequencer
        if (simStep >= 3) return;

        setIsRunning(false);
        setSimStep(3); // GEM Broadcast
        setGemLatency('0.42s');
        setIslDelay('220ms');
        
        const satName = activeConjunction.satellite_name || activeConjunction.satellite_a || 'SAT-04';
        const relayRoute = isCoordinatorFailed || coordinatorId === 'SAT-03' ? `${satName} → SAT-01 → SAT-03` : `${satName} → SAT-02`;
        setLogLines(l => [
          ...l,
          { timestamp: 'T+00.9s', message: `GEM broadcast initiated via Inter-Satellite Link (ISL) path: [${relayRoute}]`, type: 'info' }
        ]);

        const payload = {
          satellite_id: satName,
          threat_type: activeConjunction.threat_type || 'DEBRIS_CONJUNCTION',
          threat_severity: activeConjunction.probability || 0.87,
          cam_start_utc: new Date().toISOString(),
          cam_duration_s: 42.0,
          reintegration_utc: new Date(Date.now() + 1800000).toISOString(),
          imaging_slot: {
            type: 'Polygon',
            coordinates: [[[-60.5, -12.1], [-60.2, -12.3], [-59.9, -12.5], [-60.5, -12.1]]]
          },
          mission_priority: 'P1_GLOBAL_TARGET',
          mission_id: 'MX-2291',
          fuel_post_cam: `${sharedFuelRemaining.toFixed(1)} kg`,
          isl_relay_path: relayRoute.split(' → ')
        };
        setGemText(JSON.stringify(payload, null, 2));

        // T+1.5s: Stage 4 (Gap Mapped)
        setTimeout(() => {
          setSimStep(4);
          setHexCells(INITIAL_HEX_CELLS);
          setLogLines(l => [
            ...l,
            { timestamp: 'T+03.2s', message: 'Coverage Gap Mapper: Footprint deficits catalogued. 14 spatial cells flagged.', type: 'process' }
          ]);
          setGapLatency('2.3s');

          // T+3.0s: Stage 5 (Replacement Selected)
          setTimeout(() => {
            setSimStep(5);
            setCandidates(INITIAL_CANDIDATES.map(c => 
              c.id === 'SAT-05' ? { ...c, status: 'SELECTED' } : c
            ));
            setLogLines(l => [
              ...l,
              { timestamp: 'T+15.0s', message: 'Reassignment Optimizer: SAT-05 elected with suitability score: 96%.', type: 'success' }
            ]);

            // T+4.5s: Stage 6 (Retasking Issued)
            setTimeout(() => {
              setSimStep(6);
              setLogLines(l => [
                ...l,
                { timestamp: 'T+19.1s', message: `Retasking: Constellation Coordinator ${coordinatorId} broadcasted target retask commands. SAT-05 slewing.`, type: 'process' }
              ]);
              setDecisionTime('14.18s');

              // T+6.0s: Stage 7 (Mission Resumed)
              setTimeout(() => {
                setSimStep(7);
                setHexCells(prev => prev.map(c => ({ ...c, status: 'covered' })));
                setLogLines(l => [
                  ...l,
                  { timestamp: 'T+34.0s', message: 'Mission Secured: SAT-05 imaging active. Spatial gap closed. 100% target cover.', type: 'success' },
                  { timestamp: 'T+40.0s', message: `${satName} reintegration pipeline arming. Remaining fuel: ${sharedFuelRemaining.toFixed(1)} kg.`, type: 'info' }
                ]);
                setCoverageFill('92.6%');
              }, 1500);

            }, 1500);

          }, 1500);

        }, 1500);
      }
    } else {
      setIsRunning(false);
      setSimStep(0);
      setElapsed(0);
      setGemText('{}');
      setGemLatency('—');
      setGapLatency('—');
      setDecisionTime('—');
      setCoverageFill('—');
      setIslDelay('—');
      setHexCells([]);
      setCandidates(INITIAL_CANDIDATES.map(c => ({ ...c, status: 'STANDBY' })));
      setLogLines([]);
    }
  }, [activeConjunction, sharedCycleState, sharedManeuverCompleted, sharedFuelRemaining, isCoordinatorFailed, coordinatorId]);

  // Trigger ThreeJS resize when tab becomes visible to correct canvas bounds
  useEffect(() => {
    if (isVisible) {
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 50);
    }
  }, [isVisible]);

  // Use satellites prop to initialize candidate names if available
  useEffect(() => {
    if (satellites && satellites.length > 0) {
      console.log(`MissionHealingModule initialized with ${satellites.length} satellites.`);
    }
  }, [satellites]);

  // coordinator failover election control
  const handleToggleCoordinator = () => {
    if (reElectionActive) return;
    
    setReElectionActive(true);
    setIsCoordinatorFailed(true);
    setLogLines(prev => [
      ...prev,
      { timestamp: getLogTimestamp(elapsed), message: `RESILIENCE: Active Coordinator ${coordinatorId} simulated failure / signal loss. Re-electing...`, type: 'warning' }
    ]);

    setTimeout(() => {
      const nextCoord = coordinatorId === 'SAT-02' ? 'SAT-03' : 'SAT-02';
      setCoordinatorId(nextCoord);
      setIsCoordinatorFailed(false);
      setReElectionActive(false);
      setLogLines(prev => [
        ...prev,
        { timestamp: getLogTimestamp(elapsed), message: `RESILIENCE: Multi-agent consensus reached. ${nextCoord} elected as new Constellation Coordinator.`, type: 'success' }
      ]);
    }, 1200);
  };

  // Timeline orchestrator tick (1s intervals)
  useEffect(() => {
    if (!isRunning) return;

    const interval = setInterval(() => {
      setElapsed(prev => {
        const nextTime = prev + 1;
        
        // Sequence handlers based on elapsed simulation times
        if (nextTime === 1) {
          // CAM Executed
          setSimStep(2);
          setLogLines(l => [...l, { timestamp: 'T+00.4s', message: 'CAM Executed: Orbit adjustments initiated, attitude slewing active.', type: 'warning' }]);
        }
        else if (nextTime === 2) {
          // GEM Broadcast
          setSimStep(3);
          const satName = activeConjunction?.satellite_name || activeConjunction?.satellite_a || 'SAT-04';
          const relayRoute = isCoordinatorFailed || coordinatorId === 'SAT-03' ? `${satName} → SAT-01 → SAT-03` : `${satName} → SAT-02`;
          setLogLines(l => [
            ...l,
            { timestamp: 'T+00.9s', message: `GEM broadcast initiated via Inter-Satellite Link (ISL) path: [${relayRoute}]`, type: 'info' }
          ]);
          setGemLatency('0.42s');
          setIslDelay('220ms');

          // Build GEM JSON
          const payload = {
            satellite_id: satName,
            threat_type: 'DEBRIS_CONJUNCTION',
            threat_severity: 0.87,
            cam_start_utc: new Date().toISOString(),
            cam_duration_s: 42.0,
            reintegration_utc: new Date(Date.now() + 1800000).toISOString(),
            imaging_slot: {
              type: 'Polygon',
              coordinates: [[[-60.5, -12.1], [-60.2, -12.3], [-59.9, -12.5], [-60.5, -12.1]]]
            },
            mission_priority: 'P1_GLOBAL_TARGET',
            mission_id: 'MX-2291',
            fuel_post_cam: '71.4%',
            isl_relay_path: relayRoute.split(' → ')
          };
          setGemText(JSON.stringify(payload, null, 2));
        }
        else if (nextTime === 4) {
          // Gap Mapped
          setSimStep(4);
          setHexCells(INITIAL_HEX_CELLS);
          setLogLines(l => [
            ...l,
            { timestamp: 'T+03.2s', message: 'Coverage Gap Mapper: Footprint deficits catalogued. 14 spatial cells flagged.', type: 'process' }
          ]);
          setGapLatency('2.3s');
        }
        else if (nextTime === 15) {
          // Optimizer
          setSimStep(5);
          setCandidates(INITIAL_CANDIDATES.map(c => 
            c.id === 'SAT-05' ? { ...c, status: 'SELECTED' } : c
          ));
          setLogLines(l => [
            ...l,
            { timestamp: 'T+15.0s', message: 'Reassignment Optimizer: SAT-05 elected with suitability score: 96%.', type: 'success' }
          ]);
        }
        else if (nextTime === 19) {
          // Retasking issued
          setSimStep(6);
          setLogLines(l => [
            ...l,
            { timestamp: 'T+19.1s', message: `Retasking: Constellation Coordinator ${coordinatorId} broadcasted target retask commands. SAT-05 slewing.`, type: 'process' }
          ]);
          setDecisionTime('14.18s');
        }
        else if (nextTime === 34) {
          // Mission Resumed
          setSimStep(7);
          // Set all hex cells to covered status
          setHexCells(prev => prev.map(c => ({ ...c, status: 'covered' })));
          const satName = activeConjunction?.satellite_name || activeConjunction?.satellite_a || 'SAT-04';
          setLogLines(l => [
            ...l,
            { timestamp: 'T+34.0s', message: 'Mission Secured: SAT-05 imaging active. Spatial gap closed. 100% target cover.', type: 'success' },
            { timestamp: 'T+40.0s', message: `${satName} reintegration pipeline arming. Orbit stability nominal.`, type: 'info' }
          ]);
          setCoverageFill('92.6%');
          setIsRunning(false);
        }

        return nextTime;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, coordinatorId, isCoordinatorFailed]);

  // Autoscroll terminal logger
  useEffect(() => {
    if (scrollTerminalRef.current) {
      scrollTerminalRef.current.scrollTop = scrollTerminalRef.current.scrollHeight;
    }
  }, [logLines]);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // THREEJS ORBIT AND SCENE SETUP
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  useEffect(() => {
    if (!canvasContainerRef.current) return;

    const width = canvasContainerRef.current.clientWidth;
    const height = canvasContainerRef.current.clientHeight || 400;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030712, 0.08);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(2, 4, 6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    canvasContainerRef.current.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 15;
    controls.minDistance = 3;

    // Ambient Lighting
    const ambientLight = new THREE.AmbientLight(0x1e293b, 1.8);
    scene.add(ambientLight);

    // Directional Lighting
    const dirLight = new THREE.DirectionalLight(0x00f0ff, 0.8);
    dirLight.position.set(5, 3, 5);
    scene.add(dirLight);

    // Holographic Earth core
    const earthGroup = new THREE.Group();
    const coreGeo = new THREE.SphereGeometry(EARTH_RADIUS, 32, 32);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x070c1b, transparent: true, opacity: 0.85 });
    const core = new THREE.Mesh(coreGeo, coreMat);
    earthGroup.add(core);

    const gridGeo = new THREE.SphereGeometry(EARTH_RADIUS + 0.01, 24, 24);
    const gridMat = new THREE.MeshBasicMaterial({
      color: 0x00a8ff,
      wireframe: true,
      transparent: true,
      opacity: 0.2
    });
    const grid = new THREE.Mesh(gridGeo, gridMat);
    earthGroup.add(grid);

    // Equator / meridian highlight lines
    const circleGeo = new THREE.RingGeometry(EARTH_RADIUS + 0.02, EARTH_RADIUS + 0.03, 64);
    const equatorMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide, transparent: true, opacity: 0.3 });
    const equator = new THREE.Mesh(circleGeo, equatorMat);
    equator.rotation.x = Math.PI / 2;
    earthGroup.add(equator);

    const atmosphereGeo = new THREE.SphereGeometry(EARTH_RADIUS + 0.08, 32, 32);
    const atmosphereMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide
    });
    const atmosphere = new THREE.Mesh(atmosphereGeo, atmosphereMat);
    earthGroup.add(atmosphere);

    scene.add(earthGroup);

    // Starfield Background
    const starsGeo = new THREE.BufferGeometry();
    const starPositions = new Float32Array(300 * 3);
    for (let i = 0; i < 300 * 3; i++) {
      starPositions[i] = (Math.random() - 0.5) * 40;
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.04, transparent: true, opacity: 0.5 });
    const starField = new THREE.Points(starsGeo, starsMat);
    scene.add(starField);

    // Orbits Groups setup
    const orbitsGroup = new THREE.Group();
    scene.add(orbitsGroup);

    // Generate 3 Walker Delta plane paths
    const drawPlaneOrbit = (planeRaan: number) => {
      const points: THREE.Vector3[] = [];
      const numPoints = 128;
      for (let j = 0; j <= numPoints; j++) {
        const u = (j / numPoints) * Math.PI * 2;
        const ox = ORBIT_RADIUS * (Math.cos(u) * Math.cos(planeRaan) - Math.sin(u) * Math.sin(planeRaan) * Math.cos(INC));
        const oy = ORBIT_RADIUS * (Math.cos(u) * Math.sin(planeRaan) + Math.sin(u) * Math.cos(planeRaan) * Math.cos(INC));
        const oz = ORBIT_RADIUS * (Math.sin(u) * Math.sin(INC));
        points.push(new THREE.Vector3(ox, oy, oz));
      }
      const geom = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.25 });
      orbitsGroup.add(new THREE.Line(geom, mat));
    };
    drawPlaneOrbit(0);
    drawPlaneOrbit((2 * Math.PI) / 3);
    drawPlaneOrbit((4 * Math.PI) / 3);

    // Satellites setup
    const satellitesGroup = new THREE.Group();
    scene.add(satellitesGroup);
    satellitesGroupRef.current = satellitesGroup;

    // Coverage Deficit Map hex overlays
    const hexGroup = new THREE.Group();
    earthGroup.add(hexGroup);
    hexMeshesGroupRef.current = hexGroup;

    // ISL path line
    const islGeom = new THREE.BufferGeometry();
    const islMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.8, linewidth: 2 });
    const islLine = new THREE.Line(islGeom, islMat);
    scene.add(islLine);
    islLineRef.current = islLine;

    // Retasking Command beam line
    const retaskGeom = new THREE.BufferGeometry();
    const retaskMat = new THREE.LineBasicMaterial({ color: 0x00ff66, transparent: true, opacity: 0.8, linewidth: 2 });
    const retaskLine = new THREE.Line(retaskGeom, retaskMat);
    scene.add(retaskLine);
    retaskingArcRef.current = retaskLine;

    // Consensus search lines group
    const consensusLinesGroup = new THREE.Group();
    scene.add(consensusLinesGroup);

    const consensusLines: Record<string, THREE.Line> = {};
    const candidateIds = ['SAT-01', 'SAT-03', 'SAT-05', 'SAT-06'];

    candidateIds.forEach(id => {
      const geom = new THREE.BufferGeometry();
      const color = id === 'SAT-05' ? 0x00ff66 : id === 'SAT-03' ? 0xffcc00 : 0x64748b;
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: id === 'SAT-05' ? 0.8 : 0.45,
        linewidth: id === 'SAT-05' ? 2 : 1
      });
      const line = new THREE.Line(geom, mat);
      consensusLinesGroup.add(line);
      consensusLines[id] = line;
    });
    consensusLinesRef.current = consensusLines;

    // Animation Loop variables
    let animId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const time = clock.getElapsedTime();

      // Earth spin
      earthGroup.rotation.y = time * 0.03;

      // 6 Walker Delta satellite configurations
      const satsConfig = [
        { id: 'SAT-01', plane: 0, phase: 0 },
        { id: 'SAT-02', plane: 0, phase: Math.PI },
        { id: 'SAT-03', plane: 1, phase: Math.PI / 3 },
        { id: 'SAT-04', plane: 1, phase: (4 * Math.PI) / 3 },
        { id: 'SAT-05', plane: 2, phase: (2 * Math.PI) / 3 },
        { id: 'SAT-06', plane: 2, phase: (5 * Math.PI) / 3 }
      ];

      // Clean existing satellite dots
      while (satellitesGroup.children.length > 0) {
        satellitesGroup.remove(satellitesGroup.children[0]);
      }
      const updatedMeshes: Record<string, THREE.Mesh> = {};

      satsConfig.forEach((config) => {
        const raan = (config.plane * 2 * Math.PI) / 3;
        // Normal orbital propagation speed
        let orbitalSpeed = 0.1;
        let phase = config.phase + time * orbitalSpeed;

        // Space mechanics: if SAT-04 fires CAM, alter its orbit radius
        let currentRad = ORBIT_RADIUS;
        if (config.id === 'SAT-04' && simStepRef.current >= 2) {
          currentRad = ORBIT_RADIUS + 0.15 * Math.min(1.0, (time % 5) / 5);
        }

        const sx = currentRad * (Math.cos(phase) * Math.cos(raan) - Math.sin(phase) * Math.sin(raan) * Math.cos(INC));
        const sy = currentRad * (Math.cos(phase) * Math.sin(raan) + Math.sin(phase) * Math.cos(raan) * Math.cos(INC));
        const sz = currentRad * (Math.sin(phase) * Math.sin(INC));

        // Colors based on loop simulation state
        let color = 0x00f0ff; // cyber blue nominal
        let size = 0.05;

        if (config.id === 'SAT-04') {
          // Threatened
          if (simStepRef.current >= 1) {
            color = 0xff0055; // Red pulse
            size = 0.07 + 0.02 * Math.sin(time * 12);
          }
        } else if (config.id === coordinatorIdRef.current) {
          // Coordinator satellite
          color = 0x3b82f6; // Darker blue
          size = 0.06;
        } else if (config.id === 'SAT-05' && simStepRef.current >= 5) {
          // Selected replacement
          color = 0x00ff66; // cyber-green
          size = 0.06 + 0.01 * Math.sin(time * 6);
        }

        // Render dot
        const geom = new THREE.SphereGeometry(size, 8, 8);
        const mat = new THREE.MeshBasicMaterial({ color });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.set(sx, sy, sz);
        satellitesGroup.add(mesh);
        updatedMeshes[config.id] = mesh;
      });

      satelliteMeshesRef.current = updatedMeshes;

      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // DYNAMIC CONNECTIONS: ISL AND RETASKING LINES
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      const mesh04 = updatedMeshes['SAT-04'];
      const meshCoord = updatedMeshes[coordinatorIdRef.current];
      const mesh05 = updatedMeshes['SAT-05'];

      // Draw ISL path if GEM broadcast active (simStep >= 3)
      if (simStepRef.current >= 3 && mesh04 && meshCoord && islLineRef.current) {
        islLineRef.current.visible = true;
        const pts = [mesh04.position.clone(), meshCoord.position.clone()];
        islLineRef.current.geometry.setFromPoints(pts);
      } else if (islLineRef.current) {
        islLineRef.current.visible = false;
      }

      // Draw Retasking Beam if selection active (simStep >= 6)
      if (simStepRef.current >= 6 && meshCoord && mesh05 && retaskingArcRef.current) {
        retaskingArcRef.current.visible = true;
        const pts = [meshCoord.position.clone(), mesh05.position.clone()];
        retaskingArcRef.current.geometry.setFromPoints(pts);
      } else if (retaskingArcRef.current) {
        retaskingArcRef.current.visible = false;
      }

      // Draw consensus search lines if replacement phase active (simStep >= 5)
      const candidateIds = ['SAT-01', 'SAT-03', 'SAT-05', 'SAT-06'];
      candidateIds.forEach(id => {
        const line = consensusLinesRef.current[id];
        const destMesh = updatedMeshes[id];
        if (line) {
          if (simStepRef.current >= 5 && meshCoord && destMesh) {
            line.visible = true;
            const pts = [meshCoord.position.clone(), destMesh.position.clone()];
            line.geometry.setFromPoints(pts);
          } else {
            line.visible = false;
          }
        }
      });

      // 2D Projection for Satellite HUD Labels
      const container = canvasContainerRef.current;
      if (container) {
        const w = container.clientWidth;
        const h = container.clientHeight || 400;

        satsConfig.forEach((config) => {
          const mesh = updatedMeshes[config.id];
          const labelEl = labelRefs.current[config.id];
          if (mesh && labelEl) {
            const tempV = new THREE.Vector3();
            mesh.getWorldPosition(tempV);

            // Calculate front-hemisphere visibility
            const dot = tempV.clone().normalize().dot(camera.position.clone().normalize());

            // Project to screen space
            tempV.project(camera);

            const inScreen = Math.abs(tempV.x) <= 1.05 && Math.abs(tempV.y) <= 1.05 && tempV.z <= 1.0;
            const isVisibleLabel = inScreen && (dot > 0.15);

            // Determine if label is active for this step
            let showLabel = false;
            if (config.id === 'SAT-04') {
              showLabel = (simStepRef.current >= 1);
            } else if (config.id === coordinatorIdRef.current) {
              showLabel = (simStepRef.current >= 3);
            } else if (config.id === 'SAT-01' || config.id === 'SAT-03' || config.id === 'SAT-05' || config.id === 'SAT-06') {
              showLabel = (simStepRef.current >= 5);
            }

            if (isVisibleLabel && showLabel) {
              const x = (tempV.x * 0.5 + 0.5) * w;
              const y = (-(tempV.y * 0.5) + 0.5) * h;
              labelEl.style.left = `${x}px`;
              labelEl.style.top = `${y - 12}px`;
              labelEl.style.display = 'block';
              labelEl.style.opacity = '1';
            } else {
              labelEl.style.opacity = '0';
              labelEl.style.display = 'none';
            }
          }
        });

        // 2D Projection for Coverage Gap HUD Label
        const gapLabelEl = gapLabelRef.current;
        if (gapLabelEl) {
          const hexGroup = hexMeshesGroupRef.current;
          const gapMesh = hexGroup && hexGroup.children[0]; // first child is the footprint Ring
          if (gapMesh && simStepRef.current >= 4) {
            const tempV = new THREE.Vector3();
            gapMesh.getWorldPosition(tempV);

            const dot = tempV.clone().normalize().dot(camera.position.clone().normalize());

            tempV.project(camera);

            const inScreen = Math.abs(tempV.x) <= 1.05 && Math.abs(tempV.y) <= 1.05 && tempV.z <= 1.0;
            const isVisibleGap = inScreen && (dot > 0.15);

            if (isVisibleGap) {
              const x = (tempV.x * 0.5 + 0.5) * w;
              const y = (-(tempV.y * 0.5) + 0.5) * h;
              gapLabelEl.style.left = `${x}px`;
              gapLabelEl.style.top = `${y - 12}px`;
              gapLabelEl.style.display = 'block';
              gapLabelEl.style.opacity = '1';
            } else {
              gapLabelEl.style.opacity = '0';
              gapLabelEl.style.display = 'none';
            }
          } else {
            gapLabelEl.style.opacity = '0';
            gapLabelEl.style.display = 'none';
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!canvasContainerRef.current) return;
      const w = canvasContainerRef.current.clientWidth;
      const h = canvasContainerRef.current.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      if (canvasContainerRef.current) {
        canvasContainerRef.current.innerHTML = '';
      }
    };
  }, []);

  // Render hex cells inside the 3D scene (South America footprint region)
  useEffect(() => {
    const hexGroup = hexMeshesGroupRef.current;
    if (!hexGroup) return;

    // Clear old meshes
    while (hexGroup.children.length > 0) {
      hexGroup.remove(hexGroup.children[0]);
    }

    if (simStep < 4) return; // Gap not mapped yet

    // Draw footprint translucency base
    const footprintGeo = new THREE.RingGeometry(0.3, 0.32, 32);
    const footprintMat = new THREE.MeshBasicMaterial({ color: 0xff0055, side: THREE.DoubleSide, transparent: true, opacity: 0.25 });
    const footprint = new THREE.Mesh(footprintGeo, footprintMat);
    // Center it on South America (lat -12, lng -60)
    const latRad = -12 * Math.PI / 180;
    const lngRad = -60 * Math.PI / 180;
    const fx = (EARTH_RADIUS + 0.02) * Math.cos(latRad) * Math.cos(lngRad);
    const fy = (EARTH_RADIUS + 0.02) * Math.cos(latRad) * Math.sin(lngRad);
    const fz = (EARTH_RADIUS + 0.02) * Math.sin(latRad);
    footprint.position.set(fx, fy, fz);
    footprint.lookAt(0, 0, 0);
    hexGroup.add(footprint);

    // Draw 14 tiny hexagons representing cell status
    INITIAL_HEX_CELLS.forEach((cell) => {
      const isSecResumed = simStep === 7;
      let color = 0xff9900; // standard yellow
      if (isSecResumed) {
        color = 0x00ff66; // covered green
      } else if (cell.status === 'uncovered_critical') {
        color = 0xff0055; // critical red
      }

      const hexGeom = new THREE.CircleGeometry(0.025, 6);
      const hexMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
      const hexMesh = new THREE.Mesh(hexGeom, hexMat);

      // Offset slightly from South America center
      const clat = cell.lat * Math.PI / 180;
      const clng = cell.lng * Math.PI / 180;
      const hx = (EARTH_RADIUS + 0.03) * Math.cos(clat) * Math.cos(clng);
      const hy = (EARTH_RADIUS + 0.03) * Math.cos(clat) * Math.sin(clng);
      const hz = (EARTH_RADIUS + 0.03) * Math.sin(clat);

      hexMesh.position.set(hx, hy, hz);
      hexMesh.lookAt(0, 0, 0);
      hexGroup.add(hexMesh);
    });

  }, [simStep]);

  return (
    <div className="flex-grow p-3 flex flex-col space-y-2.5 max-w-[1600px] w-full mx-auto h-[calc(100vh-76px)] overflow-hidden font-mono text-[10px] text-slate-300">
      
      {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
          SECTION A: CLOSED-LOOP STATUS BANNER (COMPACT HERO)
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
      <div className="glass-panel border border-slate-800/80 p-2 rounded-xl flex flex-col space-y-1.5 shadow-md shrink-0 bg-[#090e1c]/40">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div className="space-y-0.5">
            <span className="text-[9px] text-gray-500 uppercase block tracking-wider leading-none">
              CORTEX AUTONOMOUS PROTOCOL &mdash; Status: <span className="text-cyber-blue font-bold">{sharedCortexStatus}</span>
            </span>
            <h2 className="text-xs font-black text-slate-100 flex items-center gap-1.5 leading-none">
              <Workflow className="w-3.5 h-3.5 text-cyber-blue animate-pulse" />
              CLOSED-LOOP SELF-HEALING LAYER
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {/* Loop timer countdown / elapsed */}
            <div className="bg-slate-950/80 border border-slate-900 px-2 py-0.5 rounded flex items-center gap-2 select-none text-[8.5px]">
              <Clock className="w-3 h-3 text-cyber-blue animate-pulse" />
              <div>
                <span className="text-[6.5px] text-gray-550 uppercase block leading-none">LOOP TRANSIT</span>
                <span className="text-[10px] font-bold text-cyber-blue font-mono glow-text-blue leading-none">
                  {elapsed > 0 ? `${elapsed.toFixed(1)}s` : '00.0s'}
                </span>
              </div>
              <div className="text-[6.5px] border-l border-slate-900 pl-2 leading-none">
                <span className="text-gray-500 block uppercase">TARGET</span>
                <span className="text-slate-400 font-bold font-mono">&lt; 35.0s</span>
              </div>
            </div>

            {/* Trigger Button */}
            <button
              onClick={triggerSimulation}
              disabled={isRunning}
              className={`font-black p-1.5 px-3 rounded text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all duration-300 ${
                isRunning 
                  ? 'bg-slate-900 text-gray-600 border border-slate-850 cursor-not-allowed shadow-none' 
                  : 'bg-cyber-red hover:bg-cyber-red/80 text-slate-950 border border-cyber-red/30 cursor-pointer shadow-glow-red'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              TRIGGER THREAT SIMULATION
            </button>
          </div>
        </div>

        {/* 7-Stage Node Strip Pipeline */}
        <div className="grid grid-cols-4 md:grid-cols-7 gap-1 pt-1.5 border-t border-slate-900/60 select-none">
          {stages.map((stage, idx) => {
            const num = idx + 1;
            const isCompleted = simStep > stage.minStep || (simStep === 7 && num === 7);
            const isActive = simStep === stage.minStep && (simStep !== 7 || num !== 7);
            
            return (
              <div 
                key={idx} 
                className={`p-1 rounded border text-center transition-all duration-550 flex flex-col justify-between items-center space-y-0.5 ${
                  isCompleted 
                    ? 'bg-cyber-green/5 border-cyber-green/30 text-cyber-green shadow-[0_0_10px_rgba(0,255,102,0.03)]' 
                    : isActive 
                    ? 'bg-cyber-blue/10 border-cyber-blue/60 text-cyber-blue shadow-glow-blue animate-pulse' 
                    : 'bg-slate-950/20 border-slate-900/80 text-slate-600'
                }`}
              >
                <div className="flex items-center gap-0.5 text-[7.5px] font-bold">
                  {isCompleted ? (
                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                  ) : isActive ? (
                    <span className="w-1 h-1 rounded-full bg-cyber-blue animate-ping shrink-0" />
                  ) : null}
                  <span>STAGE 0{num}</span>
                </div>
                <div className="text-[7px] leading-tight font-black uppercase text-center max-w-[100px] line-clamp-1">
                  {stage.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
          VIEWPORT-LOCKED 3-COLUMN DASHBOARD GRID
          ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-4 gap-3 overflow-hidden">
        
        {/* LEFT COLUMN: REASSIGNMENT & DECISION */}
        <div className="lg:col-span-1 flex flex-col space-y-3 min-h-0 overflow-hidden">
          
          {/* Elected Satellite Profile */}
          <div className="flex-1 glass-panel border border-slate-800/80 p-3 rounded-xl flex flex-col min-h-0 overflow-hidden bg-[#090e1c]/40">
            <div className="border-b border-slate-800 pb-1 flex justify-between items-center shrink-0">
              <h4 className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1">
                <Server className="w-3.5 h-3.5 text-cyber-blue animate-pulse" />
                ELECTED SATELLITE PROFILE
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onNavigate('cortex')}
                  className="text-[7px] text-cyber-blue hover:text-cyber-blue/80 font-bold uppercase tracking-widest border border-cyber-blue/20 bg-cyber-blue/5 px-1 py-0.5 rounded transition-all duration-300 cursor-pointer"
                >
                  &larr; CORTEX
                </button>
                <span className="text-[7px] text-gray-550 uppercase font-mono">
                  {simStep >= 5 ? 'ACTIVE' : simStep >= 3 ? 'IDENTIFIED' : 'STANDBY'}
                </span>
              </div>
            </div>

            <div className="flex-grow overflow-y-auto mt-2 space-y-2 pr-1 min-h-0">
              {simStep < 5 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-800/60 rounded p-4 uppercase select-none text-[8.5px]">
                  <Activity className="w-5 h-5 text-slate-650 mb-1 animate-pulse" />
                  {simStep >= 3 ? 'Electing Replacement...' : 'Awaiting Healing Request'}
                  <span className="text-[6.5px] text-gray-550 mt-0.5 block">
                    {simStep >= 3 ? 'Multi-agent consensus running' : 'Constellation is fully nominal'}
                  </span>
                </div>
              ) : (
                <div className="space-y-2 text-[9px] leading-tight">
                  <div className="bg-slate-950/80 border border-slate-900 p-2 rounded-lg">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[7px] text-gray-500 uppercase block font-bold">ACTIVE SPACECRAFT</span>
                      <span className="px-1 rounded text-[7px] font-bold font-mono leading-none text-cyber-green bg-cyber-green/10 border border-cyber-green/20">
                        RE-ASSIGNED
                      </span>
                    </div>
                    <strong className="text-slate-100 text-[10.5px] font-bold font-mono">CORTEX Sentinel-5 (SAT-05)</strong>
                    <span className="text-[7.5px] text-cyber-blue block font-bold font-mono mt-0.5">NORAD ID: 49512 | CLASS: LEO CONST</span>
                  </div>

                  <div className="space-y-1.5">
                    {/* Orbit Details */}
                    <div className="bg-slate-950/40 p-2 rounded border border-slate-900/60 space-y-1">
                      <div className="text-[8px] text-gray-500 uppercase font-bold border-b border-slate-900 pb-0.5">ORBITAL PARAMETERS</div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[8.5px] font-mono">
                        <div>Plane: <span className="text-slate-200">Delta Plane 3</span></div>
                        <div>Phase: <span className="text-slate-200">120.0° Position</span></div>
                        <div>Altitude: <span className="text-slate-200">549.8 km (LEO)</span></div>
                        <div>Velocity: <span className="text-slate-200">7.58 km/s</span></div>
                        <div>Inclination: <span className="text-slate-200">53.0°</span></div>
                        <div>Relay Path: <span className="text-cyber-blue font-bold">SAT-02 &rarr; SAT-05</span></div>
                      </div>
                    </div>

                    {/* Sensor / Payload specs */}
                    <div className="bg-slate-950/40 p-2 rounded border border-slate-900/60 space-y-1">
                      <div className="text-[8px] text-gray-505 uppercase font-bold border-b border-slate-900 pb-0.5">PAYLOAD SPECIFICATIONS</div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[8.5px] font-mono">
                        <div>Instrument: <span className="text-slate-200">MSI-V4 Optical</span></div>
                        <div>Swath Width: <span className="text-slate-200">120 km (Deficit Cover)</span></div>
                        <div>Resolution: <span className="text-slate-200">0.5m GSD (Pan)</span></div>
                        <div>Spectral Bands: <span className="text-slate-200">8 (VNIR + SWIR)</span></div>
                        <div>Slew Capability: <span className="text-slate-200">&plusmn;45° Roll/Pitch</span></div>
                        <div>Duty Cycle: <span className="text-slate-200">25% orbit max</span></div>
                      </div>
                    </div>

                    {/* Battery & Health */}
                    <div className="bg-slate-950/40 p-2 rounded border border-slate-900/60 space-y-1">
                      <div className="text-[8px] text-gray-500 uppercase font-bold border-b border-slate-900 pb-0.5">HEALTH & POWER DIAGNOSTICS</div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[8.5px] font-mono">
                        <div>Battery SoC: <span className="text-cyber-green font-bold">98.4% (Charging)</span></div>
                        <div>Solar Panels: <span className="text-cyber-green font-bold">Deploy/Nominal</span></div>
                        <div>Transmitter: <span className="text-slate-200">Ka-Band (Active)</span></div>
                        <div>Thermal Temp: <span className="text-slate-200">+22.4°C (Normal)</span></div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {simStep >= 5 && (
              <div className="border-t border-slate-900 pt-1.5 mt-1.5 flex justify-between items-center text-[8px] text-gray-500 uppercase shrink-0">
                <span>CONSTELLATION HEALTH:</span>
                <span className="text-cyber-green font-bold font-mono text-[9px] glow-text-green">5/6 NODES ACTIVE</span>
              </div>
            )}
          </div>

          {/* Elected Satellite Selection Analysis */}
          <div className="flex-1 glass-panel border border-slate-800/80 p-3 rounded-xl flex flex-col min-h-0 overflow-hidden bg-[#090e1c]/40">
            <div className="flex justify-between items-center border-b border-slate-800/80 pb-1.5 shrink-0">
              <h3 className="font-bold text-cyber-green uppercase tracking-wider flex items-center gap-1.5 text-[9.5px]">
                <Check className="w-3.5 h-3.5 text-cyber-green animate-pulse" />
                SELECTION RATIONALE
              </h3>
              <div className="flex items-center gap-1.5">
                <span className="text-[7.5px] text-gray-550 uppercase font-mono">
                  Time: <span className="text-cyber-blue font-bold">{decisionTime}</span>
                </span>
                <span className="text-[8.5px] bg-cyber-green/10 border border-cyber-green/30 text-cyber-green px-1.5 rounded font-bold font-mono">
                  SAT-05 ELECTED
                </span>
              </div>
            </div>

            <div className="flex-grow overflow-y-auto mt-2.5 min-h-0 pr-1 space-y-3 text-[9px] leading-snug">
              {/* Profile Card */}
              <div className="bg-slate-950/80 border border-slate-900 p-2 rounded-lg flex justify-between items-center">
                <div>
                  <span className="text-[7px] text-gray-500 uppercase block font-bold">Selected Spacecraft</span>
                  <strong className="text-slate-200 text-[10px] font-bold">CORTEX Sentinel-5 (SAT-05)</strong>
                </div>
                <div className="text-right">
                  <span className="text-[7px] text-gray-500 uppercase block font-bold">Suitability Match</span>
                  <strong className="text-cyber-green text-[10px] font-black glow-text-green">96.0% Score</strong>
                </div>
              </div>

              {/* Rationale Paragraph */}
              <p className="text-slate-400 leading-normal border-b border-slate-900 pb-2 text-[8.5px] font-mono">
                <strong className="text-slate-200">Selection Decision:</strong> Coordinator node elected <span className="text-cyber-green font-bold">SAT-05</span> to heal the coverage hole over South America. It possesses the highest visibility overlap and zero timeline conflicts, ensuring zero disruption to existing global targets.
              </p>

              {/* Detailed Specs Bar */}
              <div className="space-y-2">
                {/* Overlap */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[8px]">
                    <span className="text-slate-400 uppercase font-bold font-mono">Visibility Overlap / Coverage Match</span>
                    <span className="text-cyber-green font-bold font-mono">94.0%</span>
                  </div>
                  <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                    <div className="bg-cyber-green h-full rounded-full" style={{ width: '94%' }} />
                  </div>
                </div>

                {/* Slew Rate */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[8px]">
                    <span className="text-slate-400 uppercase font-bold font-mono">Slew Margin / Settling Reaction Rate</span>
                    <span className="text-slate-205 font-mono">1.2°/s (Attitude lock in 4.2s)</span>
                  </div>
                  <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                    <div className="bg-cyber-blue h-full rounded-full" style={{ width: '85%' }} />
                  </div>
                </div>

                {/* Fuel Budget */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[8px]">
                    <span className="text-slate-400 uppercase font-bold font-mono">Energy Propellant Budget</span>
                    <span className="text-cyber-blue font-bold font-mono">91.8 kg remaining</span>
                  </div>
                  <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden">
                    <div className="bg-[#3b82f6] h-full rounded-full" style={{ width: '91.8%' }} />
                  </div>
                </div>
              </div>

              {/* Elimination Breakdown */}
              <div className="border-t border-slate-900 pt-2 space-y-1 shrink-0">
                <span className="text-[7.5px] text-gray-550 uppercase block font-bold">
                  Candidate Elimination Rationale ({candidates.filter(c => c.id !== 'SAT-05').length} Evaluated)
                </span>
                
                <div className="grid grid-cols-3 gap-1 text-[7px] leading-tight">
                  {candidates.filter(c => c.id !== 'SAT-05').map(cand => (
                    <div key={cand.id} className="bg-slate-950/40 p-1.5 rounded border border-slate-900 text-slate-400">
                      <strong className="text-slate-300 block mb-0.5">{cand.name.replace('CORTEX ', '')} ({cand.id})</strong>
                      <span>
                        {cand.id === 'SAT-01' && 'Overlap deficit (42% overlap). Rejected.'}
                        {cand.id === 'SAT-03' && 'RF downlink timeline conflict. Rejected.'}
                        {cand.id === 'SAT-06' && 'P0 scan conflict & low fuel (42.1%).'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* KPI gauges strip */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-900/60 shrink-0">
              <div className="bg-slate-950/80 border border-slate-900 p-1 rounded-lg flex items-center gap-2">
                <div className="relative w-6.5 h-6.5 shrink-0">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#0f172a" strokeWidth="3.5" />
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#00ff66" strokeWidth="3.5" strokeDasharray="92, 100" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center text-[6.5px] font-bold text-slate-300">
                    92%
                  </div>
                </div>
                <div>
                  <span className="text-[6.5px] text-gray-550 uppercase block leading-none font-bold">CAPACITY</span>
                  <span className="text-[7.5px] text-slate-300 font-bold block leading-tight font-mono">Nominal Fill</span>
                </div>
              </div>

              <div className="bg-slate-950/80 border border-slate-900 p-1 rounded-lg flex items-center gap-2">
                <div className="relative w-6.5 h-6.5 shrink-0">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#0f172a" strokeWidth="3.5" />
                    <circle cx="18" cy="18" r="15.9" fill="none" stroke="#00f0ff" strokeWidth="3.5" strokeDasharray="96, 100" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center text-[6.5px] font-bold text-slate-300">
                    96%
                  </div>
                </div>
                <div>
                  <span className="text-[6.5px] text-gray-550 uppercase block leading-none">OVERLAP</span>
                  <span className="text-[7.5px] text-slate-300 font-bold block leading-tight">SAT-05 Pref</span>
                </div>
              </div>
            </div>
          </div>
          
          {/* Network Resilience Widget */}
          <div className="glass-panel border border-slate-800/80 p-3 rounded-xl flex flex-col justify-between shrink-0 bg-[#090e1c]/40">
            <div className="flex justify-between items-center border-b border-slate-800/80 pb-1.5 mb-1.5 shrink-0">
              <h4 className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5 text-[9px]">
                <Server className="w-3.5 h-3.5 text-cyber-blue" />
                Network Resilience
              </h4>
              <span className="text-[7px] bg-cyber-green/10 border border-cyber-green/30 text-cyber-green px-1.5 rounded font-bold font-mono">
                DECENTRALIZED
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="bg-slate-950/80 border border-slate-900 p-1 px-2 rounded-lg flex-1">
                <span className="text-[6.5px] text-gray-500 uppercase block leading-none">Elected Coordinator</span>
                <span className="text-[9.5px] font-bold text-slate-205 font-mono flex items-center gap-1 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${reElectionActive ? 'bg-cyber-orange animate-ping' : 'bg-cyber-blue'}`} />
                  {reElectionActive ? 'RE-ELECTING...' : coordinatorId}
                </span>
              </div>
              <button
                onClick={handleToggleCoordinator}
                disabled={reElectionActive}
                className={`font-bold p-1.5 px-3 rounded text-[8.5px] uppercase tracking-wider flex items-center justify-center gap-1 transition-all duration-300 ${
                  reElectionActive 
                    ? 'bg-slate-900 text-gray-650 border border-slate-850 cursor-not-allowed'
                    : 'bg-slate-900 border border-slate-800 text-cyber-orange hover:border-cyber-orange/45 cursor-pointer shadow-[0_0_10px_rgba(249,115,22,0.05)]'
                }`}
              >
                <RefreshCw className={`w-2.5 h-2.5 ${reElectionActive ? 'animate-spin' : ''}`} />
                FAILOVER
              </button>
            </div>
          </div>

        </div>

        {/* CENTER COLUMN: BIG 3D GLOBE VIEWPORT & HUD CALLOUTS */}
        <div className="lg:col-span-2 glass-panel border border-slate-800/80 rounded-xl relative overflow-hidden flex flex-col min-h-0 bg-[#030712]/15">
          {/* Header Indicators */}
          <div className="absolute top-3 left-4 z-10 pointer-events-none text-left select-none text-cyber-blue space-y-0.5">
            <div className="flex items-center gap-2 text-[9.5px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-cyber-blue animate-ping"></span>
              <span>ORBIT PROPAGATION: WALKER DELTA 3D</span>
            </div>
            <div className="text-[7px] text-gray-500 font-bold uppercase">Inclination: 53.0° | Alt: LEO (550km)</div>
          </div>

          <div className="absolute top-3 right-4 z-10 pointer-events-none text-right select-none text-gray-500 text-[8px] uppercase">
            <div>Coordinator: <span className="text-cyber-blue font-bold">{coordinatorId}</span></div>
            <div>ISL reelection: <span className="text-cyber-green font-bold">ACTIVE</span></div>
          </div>

          {/* Canvas Render Container */}
          <div ref={canvasContainerRef} className="w-full flex-grow bg-[#030712]/30 relative min-h-0" />

          {/* HUD Labels Overlay (Projected in 2D space) */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
            {/* SAT-04 Threat Label */}
            <div 
              ref={el => { labelRefs.current['SAT-04'] = el; }}
              className="absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border border-cyber-red/60 rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono shadow-[0_0_15px_rgba(255,0,85,0.25)] transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden"
            >
              <div className="flex justify-between items-center border-b border-cyber-red/30 pb-1 mb-1">
                <span className="text-cyber-red font-black">{activeConjunction?.satellite_name || 'SAT-04'} (CORTEX-4)</span>
                <span className="bg-cyber-red/20 text-cyber-red px-1 rounded text-[7px] font-bold animate-pulse">THREAT CAM</span>
              </div>
              <div className="space-y-0.5 text-gray-400">
                <div>Status: <span className="text-cyber-orange">Orbit Maneuvering</span></div>
                <div>Fuel: <span className="text-slate-200">{sharedFuelRemaining.toFixed(1)} kg remaining</span></div>
              </div>
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 bg-cyber-red rounded-full animate-ping" />
            </div>

            {/* SAT-02 Coordinator Label */}
            <div 
              ref={el => { labelRefs.current['SAT-02'] = el; }}
              className={`absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border ${coordinatorId === 'SAT-02' ? 'border-cyber-blue/60 shadow-[0_0_15px_rgba(59,130,246,0.25)]' : 'border-slate-800'} rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden`}
            >
              {coordinatorId === 'SAT-02' ? (
                <>
                  <div className="flex justify-between items-center border-b border-cyber-blue/30 pb-1 mb-1">
                    <span className="text-cyber-blue font-black">SAT-02 (COORDINATOR)</span>
                    <span className="bg-cyber-blue/20 text-cyber-blue px-1 rounded text-[7px] font-bold">ACTIVE</span>
                  </div>
                  <div className="space-y-0.5 text-gray-400">
                    <div>Role: <span className="text-slate-200">Consensus Leader</span></div>
                    <div>ISL Relay: <span className="text-cyber-blue font-bold">Active</span></div>
                  </div>
                  <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
                  <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 bg-cyber-blue rounded-full animate-ping" />
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center border-b border-slate-800 pb-1 mb-1">
                    <span className="text-slate-200 font-black">SAT-02 (Sentinel-2)</span>
                    <span className="bg-slate-805 text-slate-400 px-1 rounded text-[7px] font-bold">STANDBY</span>
                  </div>
                  <div className="space-y-0.5 text-gray-400">
                    <div>Status: <span className="text-slate-200">Standby Node</span></div>
                    <div>Fuel Budget: <span className="text-slate-200">88.5%</span></div>
                  </div>
                  <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
                </>
              )}
            </div>

            {/* SAT-01 Evaluation Label */}
            <div 
              ref={el => { labelRefs.current['SAT-01'] = el; }}
              className="absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border border-slate-800 rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono shadow-md transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden"
            >
              <div className="flex justify-between items-center border-b border-slate-800 pb-1 mb-1">
                <span className="text-slate-200 font-black">SAT-01 (Sentinel-1)</span>
                <span className="bg-cyber-red/10 text-cyber-red border border-cyber-red/20 px-1 rounded text-[7px] font-bold">REJECTED</span>
              </div>
              <div className="space-y-0.5 text-gray-400">
                <div>Score: <span className="text-cyber-red font-bold">68%</span></div>
                <div>Overlap: <span className="text-slate-200">42% (Low)</span></div>
              </div>
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
            </div>

            {/* SAT-03 Evaluation Label */}
            <div 
              ref={el => { labelRefs.current['SAT-03'] = el; }}
              className={`absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border ${coordinatorId === 'SAT-03' ? 'border-cyber-blue/60 shadow-[0_0_15px_rgba(59,130,246,0.25)]' : 'border-slate-800'} rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden`}
            >
              {coordinatorId === 'SAT-03' ? (
                <>
                  <div className="flex justify-between items-center border-b border-cyber-blue/30 pb-1 mb-1">
                    <span className="text-cyber-blue font-black">SAT-03 (COORDINATOR)</span>
                    <span className="bg-cyber-blue/20 text-cyber-blue px-1 rounded text-[7px] font-bold">ACTIVE</span>
                  </div>
                  <div className="space-y-0.5 text-gray-400">
                    <div>Role: <span className="text-slate-200">Consensus Leader</span></div>
                    <div>ISL Relay: <span className="text-cyber-blue font-bold">Active</span></div>
                  </div>
                  <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
                  <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 bg-cyber-blue rounded-full animate-ping" />
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center border-b border-slate-800 pb-1 mb-1">
                    <span className="text-slate-200 font-black">SAT-03 (Sentinel-3)</span>
                    <span className="bg-cyber-orange/10 text-cyber-orange border border-cyber-orange/20 px-1 rounded text-[7px] font-bold">REJECTED</span>
                  </div>
                  <div className="space-y-0.5 text-gray-400">
                    <div>Score: <span className="text-cyber-orange font-bold">72%</span></div>
                    <div>Overlap: <span className="text-slate-200">67%</span></div>
                  </div>
                  <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
                </>
              )}
            </div>

            {/* SAT-05 Evaluation / Elected Label */}
            <div 
              ref={el => { labelRefs.current['SAT-05'] = el; }}
              className={`absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border ${simStep === 7 ? 'border-cyber-green/60' : 'border-cyber-green/80'} rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono shadow-[0_0_15px_rgba(0,255,102,0.3)] transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden`}
            >
              <div className="flex justify-between items-center border-b border-cyber-green/30 pb-1 mb-1">
                <span className="text-cyber-green font-black">SAT-05 (Sentinel-5)</span>
                <span className={`bg-cyber-green/20 text-cyber-green px-1 rounded text-[7px] font-bold ${simStep === 7 ? '' : 'animate-pulse'}`}>
                  {simStep === 7 ? 'ACTIVE HEALING' : 'ELECTED REPLACEMENT'}
                </span>
              </div>
              <div className="space-y-0.5 text-gray-400">
                <div>Suitability: <span className="text-cyber-green font-bold">96%</span></div>
                <div>Overlap: <span className="text-slate-200">94%</span></div>
              </div>
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 bg-cyber-green rounded-full animate-ping" />
            </div>

            {/* SAT-06 Evaluation Label */}
            <div 
              ref={el => { labelRefs.current['SAT-06'] = el; }}
              className="absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border border-slate-800 rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono shadow-md transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden"
            >
              <div className="flex justify-between items-center border-b border-slate-800 pb-1 mb-1">
                <span className="text-slate-205 font-black">SAT-06 (Sentinel-6)</span>
                <span className="bg-cyber-red/10 text-cyber-red border border-cyber-red/20 px-1 rounded text-[7px] font-bold">REJECTED</span>
              </div>
              <div className="space-y-0.5 text-gray-400">
                <div>Score: <span className="text-cyber-red font-bold">45%</span></div>
                <div>Overlap: <span className="text-slate-200">35%</span></div>
              </div>
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
            </div>

            {/* South America Coverage Gap Label */}
            <div 
              ref={gapLabelRef}
              className={`absolute transform -translate-x-1/2 -translate-y-full mb-3 bg-slate-950/95 border ${simStep === 7 ? 'border-cyber-green/60' : 'border-cyber-red/80'} rounded px-2.5 py-2 text-[8px] text-slate-300 w-44 font-mono shadow-[0_0_15px_rgba(239,68,68,0.25)] transition-opacity duration-150 pointer-events-auto select-none opacity-0 hidden`}
            >
              <div className="flex justify-between items-center border-b border-slate-800 pb-1 mb-1">
                <span className={simStep === 7 ? 'text-cyber-green font-black' : 'text-cyber-red font-black'}>
                  {simStep === 7 ? 'GAP HEALED' : 'COVERAGE GAP'}
                </span>
                <span className={`px-1 rounded text-[7px] font-bold ${simStep === 7 ? 'bg-cyber-green/20 text-cyber-green' : 'bg-cyber-red/20 text-cyber-red animate-pulse'}`}>
                  {simStep === 7 ? '100% COVERED' : 'CRITICAL DEFICIT'}
                </span>
              </div>
              <div className="space-y-0.5 text-gray-400">
                <div>Sector: <span className="text-slate-200">South America</span></div>
                <div>Cells: <span className="text-slate-200">14 cells deficit</span></div>
              </div>
              <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-full w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-slate-950/95" />
              <div className={`absolute bottom-0 left-1/2 transform -translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 ${simStep === 7 ? 'bg-cyber-green' : 'bg-cyber-red'} rounded-full animate-ping`} />
            </div>
          </div>

          {/* Color Code Legend */}
          <div className="absolute bottom-3 left-4 z-10 bg-slate-950/85 border border-slate-900 rounded-lg p-2 flex gap-3.5 text-[8.5px] uppercase tracking-wider font-bold select-none pointer-events-none">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded bg-cyber-blue shrink-0" />
              <span className="text-slate-400">Nominal</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded bg-cyber-red shrink-0" />
              <span className="text-slate-400">Threat/Gap</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded bg-[#3b82f6] shrink-0" />
              <span className="text-slate-400">Coordinator</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded bg-cyber-green shrink-0" />
              <span className="text-slate-400">Replacement</span>
            </div>
          </div>

          {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
              SECTION G: FLOATING INCIDENT REPORT OVERLAY CARD
              ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
          {simStep === 7 && (
            <div className="absolute bottom-3 right-3 left-3 md:left-auto md:w-96 z-30 glass-panel border border-cyber-green/45 bg-[#05140f]/95 p-3 rounded-xl shadow-[0_0_20px_rgba(0,255,102,0.12)] animate-fadeIn flex flex-col space-y-2 pointer-events-auto select-none font-mono">
              <div className="flex justify-between items-center border-b border-slate-805 pb-1.5 gap-2">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4.5 h-4.5 text-cyber-green animate-pulse" />
                  <div>
                    <span className="text-[8px] text-cyber-green font-bold uppercase block leading-none">Mitigation Active</span>
                    <h3 className="text-[10px] font-black text-slate-100 leading-tight">CLOSED-LOOP HEALING COMPLETED</h3>
                  </div>
                </div>
                
                <button 
                  onClick={() => alert("Report downloaded successfully (STUB).")}
                  className="bg-slate-900 hover:bg-slate-850 border border-slate-800 text-slate-350 font-bold p-1 px-2 rounded flex items-center gap-1 text-[8.5px] uppercase tracking-wider transition-all duration-300 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  INCIDENT REPORT
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[8.5px]">
                <div className="bg-slate-950/60 p-1 px-1.5 rounded border border-slate-900/50">
                  <span className="text-gray-500 block text-[7px] uppercase leading-none">Impacted Sat</span>
                  <strong className="text-slate-200">{activeConjunction?.satellite_name || 'SAT-04'} ({sharedSelectedOptionId || 'OP-B'} burn)</strong>
                </div>
                <div className="bg-slate-950/60 p-1 px-1.5 rounded border border-slate-900/50">
                  <span className="text-gray-500 block text-[7px] uppercase leading-none">Replacement Node</span>
                  <strong className="text-cyber-green">SAT-05 (Active)</strong>
                </div>
              </div>

              {/* Scoreboard tiles */}
              <div className="grid grid-cols-3 gap-1 pt-1 shrink-0">
                {[
                  { label: 'E2E TIMER', val: `${elapsed.toFixed(1)}s`, target: '< 35s', pass: elapsed <= 35.0 },
                  { label: 'GAP MAPPED', val: gapLatency, target: '< 5s', pass: true },
                  { label: 'COV FILL', val: coverageFill, target: '≥ 80%', pass: true }
                ].map((metric, idx) => (
                  <div key={idx} className="bg-slate-955/80 border border-slate-900/55 p-1 rounded text-center space-y-0.5">
                    <span className="text-[6.5px] text-gray-550 font-bold block uppercase leading-none">{metric.label}</span>
                    <div className={`text-[8.5px] font-black font-mono leading-none ${metric.pass ? 'text-cyber-green' : 'text-cyber-red'}`}>
                      {metric.val}
                    </div>
                    <span className={`text-[5.5px] px-0.5 rounded font-bold uppercase leading-none inline-block ${
                      metric.pass ? 'text-cyber-green bg-cyber-green/5 border border-cyber-green/20' : 'text-cyber-red bg-cyber-red/5 border border-cyber-red/20'
                    }`}>
                      {metric.pass ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: CDM LIST, GEM PAYLOAD, LIVE EVENT LOG */}
        <div className="lg:col-span-1 flex flex-col space-y-3 min-h-0 overflow-hidden">
          
          {/* Coverage Deficit Map (CDM) */}
          <div className="flex-1 glass-panel border border-slate-800/80 p-3 rounded-xl flex flex-col min-h-0 overflow-hidden bg-[#090e1c]/40">
            <div className="flex justify-between items-center border-b border-slate-800/80 pb-1.5 shrink-0">
              <h3 className="font-bold text-slate-205 uppercase tracking-wider flex items-center gap-1.5 text-[9px]">
                <Layers className="w-3.5 h-3.5 text-cyber-red" />
                DEFICIT HEATMAP (CDM)
              </h3>
              <div className="flex items-center gap-1 text-[8.5px]">
                <span className="text-[7px] text-gray-500 uppercase font-mono">Mapped:</span>
                <span className="bg-cyber-red/10 border border-cyber-red/30 text-cyber-red px-1 rounded font-bold font-mono">
                  {gapLatency}
                </span>
              </div>
            </div>

            <div className="flex-grow overflow-y-auto mt-2 space-y-1.5 pr-1 min-h-0">
              {hexCells.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-650 py-10 uppercase tracking-wider border border-dashed border-slate-900 rounded bg-slate-950/10 font-bold select-none text-[8.5px]">
                  No active coverage gaps
                </div>
              ) : (
                hexCells.map((cell) => (
                  <div 
                    key={cell.id} 
                    className={`p-1.5 rounded border flex items-center justify-between text-[8.5px] transition-all duration-300 ${
                      cell.status === 'covered' 
                        ? 'bg-cyber-green/5 border-cyber-green/20 text-cyber-green' 
                        : cell.status === 'uncovered_critical' 
                        ? 'bg-cyber-red/5 border-cyber-red/35 text-cyber-red shadow-[0_0_10px_rgba(255,0,85,0.01)]' 
                        : 'bg-cyber-orange/5 border-cyber-orange/20 text-cyber-orange'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-bold">
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        cell.status === 'covered' ? 'bg-cyber-green' : cell.status === 'uncovered_critical' ? 'bg-cyber-red' : 'bg-cyber-orange'
                      }`} />
                      <span>{cell.id}</span>
                    </div>
                    <div className="text-[7.5px] text-gray-500 font-mono">
                      {cell.lat.toFixed(1)} / {cell.lng.toFixed(1)}
                    </div>
                    <div className="font-bold font-mono">
                      {cell.status === 'covered' ? '0.00' : cell.score.toFixed(2)} DEF
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* GEM Live Payload Stream */}
          <div className="h-40 glass-panel border border-slate-800/80 p-3 rounded-xl flex flex-col min-h-0 overflow-hidden bg-[#090e1c]/40">
            <div className="flex justify-between items-center border-b border-slate-800/80 pb-1.5 shrink-0">
              <h3 className="font-bold text-slate-205 uppercase tracking-wider flex items-center gap-1.5 text-[9px]">
                <Terminal className="w-3.5 h-3.5 text-cyber-blue" />
                GEM PAYLOAD LOG
              </h3>
              <div className="flex items-center gap-2 text-[8px]">
                <span className="text-[7px] text-gray-500 uppercase font-mono">GEM:</span>
                <span className="bg-cyber-blue/10 border border-cyber-blue/30 text-cyber-blue px-1 rounded font-bold font-mono">
                  {gemLatency}
                </span>
                <span className="text-[7px] text-gray-500 uppercase font-mono">ISL:</span>
                <span className="bg-cyber-blue/10 border border-cyber-blue/30 text-cyber-blue px-1 rounded font-bold font-mono">
                  {islDelay}
                </span>
              </div>
            </div>

            <div className="flex-grow bg-slate-950/90 border border-slate-900 rounded p-2 mt-2 overflow-y-auto font-mono text-[8px] text-cyber-blue leading-normal select-text min-h-0">
              <pre className="whitespace-pre-wrap">{gemText}</pre>
            </div>
          </div>

          {/* Live Mission Event Log */}
          <div className="h-44 glass-panel border border-slate-800/80 p-3 rounded-xl flex flex-col min-h-0 overflow-hidden bg-[#090e1c]/40">
            <div className="flex justify-between items-center border-b border-slate-800 pb-1.5 shrink-0">
              <h4 className="font-bold text-slate-205 uppercase tracking-wider flex items-center gap-1.5 text-[9px]">
                <Activity className="w-3.5 h-3.5 text-cyber-blue animate-pulse" />
                EVENT TIMELINE LOG
              </h4>
            </div>

            <div 
              ref={scrollTerminalRef}
              className="flex-grow bg-slate-950/70 border border-slate-900/60 p-2 mt-2 rounded overflow-y-auto font-mono text-[8px] leading-tight space-y-1 pr-1 min-h-0"
            >
              {logLines.length === 0 ? (
                <div className="text-slate-600 uppercase text-center py-6 text-[8px]">Monitoring networks... nominal standby.</div>
              ) : (
                logLines.map((log, index) => {
                  let colorClass = 'text-slate-350';
                  if (log.type === 'critical') colorClass = 'text-cyber-red font-bold';
                  else if (log.type === 'warning') colorClass = 'text-cyber-orange font-bold';
                  else if (log.type === 'success') colorClass = 'text-cyber-green font-bold';
                  else if (log.type === 'process') colorClass = 'text-cyber-blue';
                  
                  return (
                    <div key={index} className="flex gap-1.5 items-start">
                      <span className="text-gray-505 shrink-0 select-none">{log.timestamp}</span>
                      <span className="text-slate-700 shrink-0 select-none">|</span>
                      <span className={colorClass}>{log.message}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
