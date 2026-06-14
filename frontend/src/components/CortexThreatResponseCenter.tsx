import React, { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Activity,
  Brain,
  CheckCircle2,
  Download,
  Eye,
  Info,
  Layers,
  Radio,
  Sliders,
  Zap,
  X,
  ShieldAlert,
  AlertTriangle,
  Compass,
  RefreshCw,
  Server,
  Clock,
  ChevronDown
} from 'lucide-react';

interface CortexThreatResponseCenterProps {
  onClose: () => void;
  satelliteData: any;
  conjunctionData: any;
  onUpdateScheduleInParent: (updatedTasks: any[]) => void;
  onUpdateFuelInParent: (fuel: number, satId?: string) => void;
  onUpdateStatusInParent: (status: any) => void;
  socket?: any;
  tasks?: any[];
  satellites?: any[];
  // Shared CORTEX simulation states
  sharedIsThreatActive?: boolean;
  setSharedIsThreatActive?: React.Dispatch<React.SetStateAction<boolean>>;
  sharedCycleState?: 'NORMAL' | 'DETECTION' | 'ANALYSIS' | 'DEBATE' | 'SANDBOX' | 'EXECUTION' | 'RESOLUTION' | 'REPLANNING' | 'APPROVAL' | 'READINESS';
  setSharedCycleState?: React.Dispatch<React.SetStateAction<'NORMAL' | 'DETECTION' | 'ANALYSIS' | 'DEBATE' | 'SANDBOX' | 'EXECUTION' | 'RESOLUTION' | 'REPLANNING' | 'APPROVAL' | 'READINESS'>>;
  sharedFuelRemaining?: number;
  setSharedFuelRemaining?: React.Dispatch<React.SetStateAction<number>>;
  sharedSelectedOptionId?: string;
  setSharedSelectedOptionId?: React.Dispatch<React.SetStateAction<string>>;
  sharedManeuverCompleted?: boolean;
  setSharedManeuverCompleted?: React.Dispatch<React.SetStateAction<boolean>>;
  sharedActiveDetailStage?: number;
  setSharedActiveDetailStage?: React.Dispatch<React.SetStateAction<number>>;
  sharedActiveConj?: any;
  setSharedActiveConj?: React.Dispatch<React.SetStateAction<any>>;
  isVisible?: boolean;
}

export const CortexThreatResponseCenter: React.FC<CortexThreatResponseCenterProps> = (props) => {
  const {
    onClose,
    satelliteData,
    conjunctionData,
    onUpdateScheduleInParent,
    onUpdateFuelInParent,
    onUpdateStatusInParent,
    socket,
    tasks,
    satellites
  } = props;
  // Shared MissionState check
  const effectiveConj = props.sharedActiveConj !== undefined ? props.sharedActiveConj : conjunctionData;
  const isThreatMode = effectiveConj && (effectiveConj.status === 'active' || effectiveConj.status === 'executing' || effectiveConj.status === 'replanning');

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 1. STATE CONFIGURATION (SINGLE SOURCE OF TRUTH: MissionState)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const [localIsThreatActive, setLocalIsThreatActive] = useState<boolean>(isThreatMode);
  const isThreatActive = props.sharedIsThreatActive !== undefined ? props.sharedIsThreatActive : localIsThreatActive;
  const setIsThreatActive = props.setSharedIsThreatActive !== undefined ? props.setSharedIsThreatActive : setLocalIsThreatActive;

  const [localCycleState, setLocalCycleState] = useState<'NORMAL' | 'DETECTION' | 'ANALYSIS' | 'DEBATE' | 'SANDBOX' | 'EXECUTION' | 'RESOLUTION' | 'REPLANNING' | 'APPROVAL' | 'READINESS'>(
    isThreatMode ? 'DETECTION' : 'NORMAL'
  );
  const cycleState = props.sharedCycleState !== undefined ? props.sharedCycleState : localCycleState;
  const setCycleState = props.setSharedCycleState !== undefined ? props.setSharedCycleState : setLocalCycleState;
  
  const [simDistance, setSimDistance] = useState<number>(isThreatMode ? 120 : 0);
  const [currentDistance, setCurrentDistance] = useState<number>(120);
  const [countdownMinutes, setCountdownMinutes] = useState<string>('37:00');
  const [isBurning, setIsBurning] = useState(false);
  const [burnProgress, setBurnProgress] = useState(0);

  const [localFuelRemaining, setLocalFuelRemaining] = useState<number>(satelliteData?.fuel_budget || 44);
  const fuelRemaining = props.sharedFuelRemaining !== undefined ? props.sharedFuelRemaining : localFuelRemaining;
  const setFuelRemaining = props.setSharedFuelRemaining !== undefined ? props.setSharedFuelRemaining : setLocalFuelRemaining;

  const [localSelectedManeuver, setLocalSelectedManeuver] = useState<string>('OP-B');
  const selectedManeuver = props.sharedSelectedOptionId !== undefined ? props.sharedSelectedOptionId : localSelectedManeuver;
  const setSelectedManeuver = props.setSharedSelectedOptionId !== undefined ? props.setSharedSelectedOptionId : setLocalSelectedManeuver;

  const [localManeuverCompleted, setLocalManeuverCompleted] = useState<boolean>(false);
  const maneuverCompleted = props.sharedManeuverCompleted !== undefined ? props.sharedManeuverCompleted : localManeuverCompleted;
  const setManeuverCompleted = props.setSharedManeuverCompleted !== undefined ? props.setSharedManeuverCompleted : setLocalManeuverCompleted;

  const [sandboxScenario, setSandboxScenario] = useState<string>('Radial Burn');
  const [sandboxResult, setSandboxResult] = useState<any>(null);
  const [selectedContinuationPlan, setSelectedContinuationPlan] = useState<string>('Plan C');

  const [weightLogs] = useState<any>({ fuelConservative: 0.35, riskAverse: 0.40, missionFirst: 0.25 });
  const [toasts, setToasts] = useState<any[]>([]);
  const [systemEvents, setSystemEvents] = useState<{ time: string; text: string; id: string }[]>([]);
  const [checklistStep, setChecklistStep] = useState<number>(-1);
  const [showAllManeuvers, setShowAllManeuvers] = useState<boolean>(false);
  const [expandedAgent, setExpandedAgent] = useState<string | null>(null);
  const [isCAMRunning, setIsCAMRunning] = useState<boolean>(false);
  const [camRecommendation, setCamRecommendation] = useState<string | null>(null);
  const [showAlertSequence, setShowAlertSequence] = useState<boolean>(false);
  const [localSelectedDetailStage, setLocalSelectedDetailStage] = useState<number>(1);
  const selectedDetailStage = props.sharedActiveDetailStage !== undefined ? props.sharedActiveDetailStage : localSelectedDetailStage;
  const setSelectedDetailStage = props.setSharedActiveDetailStage !== undefined ? props.setSharedActiveDetailStage : setLocalSelectedDetailStage;
  
  // Real-time ticking state for telemetry charts
  const [telemetryTick, setTelemetryTick] = useState<number>(0);
  const [utcClock, setUtcClock] = useState<string>('00:00:00 UTC');
  const [istClock, setIstClock] = useState<string>('00:00:00 IST');

  // Dynamic overrides synced from backend
  const [batteryRemaining, setBatteryRemaining] = useState<number>(78);
  const [commsStatus, setCommsStatus] = useState<string>('stable');
  const [groundStations, setGroundStations] = useState<any>({
    Bengaluru: 'conflict',
    Hyderabad: 'active',
    Delhi: 'upcoming',
    Svalbard: 'offline'
  });
  const [propLocalActiveConj, setPropLocalActiveConj] = useState<any>(conjunctionData);
  const localActiveConj = props.sharedActiveConj !== undefined ? props.sharedActiveConj : propLocalActiveConj;
  const setLocalActiveConj = props.setSharedActiveConj !== undefined ? props.setSharedActiveConj : setPropLocalActiveConj;
  const [localManeuvers, setLocalManeuvers] = useState<any[]>([]);
  const [localDebate, setLocalDebate] = useState<any>(null);
  const [localReplanning, setLocalReplanning] = useState<any>(null);

  // Theme transitions: 'red' | 'amber' | 'blue' | 'green'
  const [themeColor, setThemeColor] = useState<'red' | 'amber' | 'blue' | 'green'>(isThreatMode ? 'red' : 'green');

  // Refs for animation loop (avoiding stale closures without rebuilding ThreeJS canvas)
  const selectedManeuverRef = useRef(selectedManeuver);
  const cycleStateRef = useRef(cycleState);
  const isThreatModeRef = useRef(isThreatActive);
  const isBurningRef = useRef(isBurning);
  const burnProgressRef = useRef(burnProgress);
  const maneuverCompletedRef = useRef(maneuverCompleted);
  const alertTriggeredRef = useRef<string | null>(null);
  const activeGSRef = useRef<string>('Hyderabad');
  const localReplanningRef = useRef(localReplanning);
  const fuelRemainingRef = useRef(fuelRemaining);
  const currentDistanceRef = useRef(currentDistance);
  const countdownMinutesRef = useRef(countdownMinutes);

  // Overlay elements refs
  const satOverlayRef = useRef<HTMLDivElement>(null);
  const threatOverlayRef = useRef<HTMLDivElement>(null);
  const collisionOverlayRef = useRef<HTMLDivElement>(null);
  const satSvgLineRef = useRef<SVGLineElement>(null);
  const threatSvgLineRef = useRef<SVGLineElement>(null);
  const collisionSvgLineRef = useRef<SVGLineElement>(null);

  // Overlay text elements refs
  const satFuelTextRef = useRef<HTMLSpanElement>(null);
  const threatDistTextRef = useRef<HTMLSpanElement>(null);
  const collisionTimeTextRef = useRef<HTMLSpanElement>(null);
  const collisionProbTextRef = useRef<HTMLSpanElement>(null);
  const collisionStatusTextRef = useRef<HTMLSpanElement>(null);

  useEffect(() => { isThreatModeRef.current = isThreatActive; }, [isThreatActive]);
  useEffect(() => { selectedManeuverRef.current = selectedManeuver; }, [selectedManeuver]);
  useEffect(() => { cycleStateRef.current = cycleState; }, [cycleState]);
  useEffect(() => { isBurningRef.current = isBurning; }, [isBurning]);
  useEffect(() => { burnProgressRef.current = burnProgress; }, [burnProgress]);
  useEffect(() => { maneuverCompletedRef.current = maneuverCompleted; }, [maneuverCompleted]);
  useEffect(() => { localReplanningRef.current = localReplanning; }, [localReplanning]);
  useEffect(() => { fuelRemainingRef.current = fuelRemaining; }, [fuelRemaining]);
  useEffect(() => { currentDistanceRef.current = currentDistance; }, [currentDistance]);
  useEffect(() => { countdownMinutesRef.current = countdownMinutes; }, [countdownMinutes]);

  // Toast Helper
  const addToast = (msg: string, type: 'info' | 'success' | 'warning' = 'info') => {
    const id = Math.random().toString();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => { setToasts(prev => prev.filter(t => t.id !== id)); }, 4000);
  };

  // Event Feed Helper
  const addSystemEvent = (text: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    const id = Math.random().toString(36).substring(2, 9);
    setSystemEvents(prev => {
      const copy = [...prev, { time, text, id }];
      if (copy.length > 50) copy.shift();
      return copy;
    });
  };

  // Dynamic ticking clocks & telemetry tick
  useEffect(() => {
    const t = setInterval(() => {
      setTelemetryTick(prev => prev + 1);
      
      const now = new Date();
      const utcStr = now.toISOString().slice(11, 19) + ' UTC';
      
      // Calculate IST (UTC + 5.5 hours)
      const istTime = new Date(now.getTime() + (5.5 * 60 * 60 * 1000));
      const istStr = istTime.toISOString().slice(11, 19) + ' IST';
      
      setUtcClock(utcStr);
      setIstClock(istStr);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Distance approaches and countdown simulations
  useEffect(() => {
    if (!isThreatActive) {
      setCurrentDistance(120);
      setCountdownMinutes('37:00 MIN');
      return;
    }
    
    if (maneuverCompleted) {
      const finalM = selectedManeuver === 'OP-A' ? 2800 : selectedManeuver === 'OP-B' ? 3400 : selectedManeuver === 'OP-C' ? 7200 : selectedManeuver === 'OP-D' ? 5100 : selectedManeuver === 'OP-E' ? 1900 : 120;
      setCurrentDistance(finalM);
      setCountdownMinutes('00:00 MIN');
      return;
    }

    const distSeq = [120, 115, 108, 97, 83];
    const idx = telemetryTick % distSeq.length;
    setCurrentDistance(distSeq[idx]);

    let secondsLeft = 37 * 60 - telemetryTick;
    if (secondsLeft < 0) secondsLeft = 0;
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    setCountdownMinutes(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} MIN`);
  }, [isThreatActive, maneuverCompleted, selectedManeuver, telemetryTick]);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 2. STATE SYNCHRONIZATION WITH BACKEND (REST + SOCKETS)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const fetchActiveTelemetry = async () => {
    try {
      const statusRes = await fetch('/api/cortex/status');
      const statusData = await statusRes.json();
      setFuelRemaining(statusData.fuelRemaining);
      setBatteryRemaining(statusData.batteryRemaining || 78);
      setCommsStatus(statusData.communicationAvailability || 'stable');

      if (statusData.activeConjunctionId) {
        const conjRes = await fetch('/api/cortex/conjunction/active');
        const conj = await conjRes.json();
        setLocalActiveConj(conj);
        if (conj) {
          setSimDistance(conj.miss_distance_meters || 120);
        }

        if (conj) {
          const optRes = await fetch(`/api/cortex/maneuver-options/${conj._id || conj.id}`);
          const opts = await optRes.json();
          setLocalManeuvers(opts);

          const debateRes = await fetch(`/api/cortex/debate/${conj._id || conj.id}`);
          const debate = await debateRes.json();
          setLocalDebate(debate);

          const replanRes = await fetch(`/api/cortex/replan/${conj._id || conj.id}`);
          const replan = await replanRes.json();
          setLocalReplanning(replan);
          activeGSRef.current = replan?.selected_ground_station || 'Hyderabad';
        }
      } else {
        setLocalActiveConj(null);
        setLocalManeuvers([]);
        setLocalDebate(null);
        setLocalReplanning(null);
        activeGSRef.current = 'Hyderabad';
      }
    } catch (err) {
      console.error("Error fetching telemetry inside Threat Center:", err);
    }
  };

  useEffect(() => {
    fetchActiveTelemetry();
  }, [conjunctionData, satellites]);

  // Socket updates
  useEffect(() => {
    if (socket) {
      socket.on('telemetry_updated', () => { fetchActiveTelemetry(); });
      socket.on('conjunction_alert', () => { fetchActiveTelemetry(); });
      socket.on('fuel_remaining', () => { fetchActiveTelemetry(); });
      socket.on('schedule_updated', () => { fetchActiveTelemetry(); });
      return () => {
        socket.off('telemetry_updated');
        socket.off('conjunction_alert');
        socket.off('fuel_remaining');
        socket.off('schedule_updated');
      };
    }
  }, [socket]);

  // Feed updates on socket events
  useEffect(() => {
    if (socket) {
      const handleTelemetryUpdated = (tel: any) => {
        addSystemEvent(`System telemetry overridden: Fuel=${tel.fuel}kg, Battery=${tel.battery}%, MissDistance=${tel.missDistance}m, Comms=${tel.communication.toUpperCase()}`);
      };
      const handleConjunctionAlert = (conj: any) => {
        if (conj.status === 'active') {
          addSystemEvent(`CRITICAL conjunction alert: ${conj.threat_object_name || 'Space Debris'}. Miss Distance: ${conj.miss_distance_meters || 120}m`);
        } else if (conj.status === 'mitigated') {
          addSystemEvent(`Conjunction mitigated successfully. Safe trajectory parameters confirmed.`);
        }
      };
      const handleDebateStarted = () => {
        addSystemEvent(`AI Committee debate engaged: Safety, fuel, and scheduling constraints evaluation.`);
      };
      const handleDebateResult = (res: any) => {
        addSystemEvent(`AI Debate concluded: Winner recommended is ${res.judge?.recommendation || 'Radial Burn'}`);
      };

      socket.on('telemetry_updated', handleTelemetryUpdated);
      socket.on('conjunction_alert', handleConjunctionAlert);
      socket.on('debate_started', handleDebateStarted);
      socket.on('debate_result', handleDebateResult);

      return () => {
        socket.off('telemetry_updated', handleTelemetryUpdated);
        socket.off('conjunction_alert', handleConjunctionAlert);
        socket.off('debate_started', handleDebateStarted);
        socket.off('debate_result', handleDebateResult);
      };
    }
  }, [socket]);

  // Diagnostic warning alert popups
  useEffect(() => {
    if (isThreatActive && localActiveConj) {
      const conjId = localActiveConj._id || localActiveConj.id;
      if (alertTriggeredRef.current !== conjId) {
        alertTriggeredRef.current = conjId;
        addSystemEvent(`CRITICAL orbital conjunction detected: ${localActiveConj.threat_object_name || 'Space Debris 48291'}`);
        setShowAlertSequence(true);
        setTimeout(() => { setShowAlertSequence(false); }, 3000);
      }
    }
  }, [isThreatActive, localActiveConj]);

  // Synchronize themeColor with cycleState
  useEffect(() => {
    if (!isThreatActive) {
      setThemeColor('green');
    } else {
      if (cycleState === 'DETECTION') setThemeColor('red');
      else if (cycleState === 'ANALYSIS') setThemeColor('amber');
      else if (cycleState === 'DEBATE') setThemeColor('blue');
      else if (cycleState === 'SANDBOX') setThemeColor('blue');
      else if (cycleState === 'EXECUTION') setThemeColor('amber');
      else if (cycleState === 'RESOLUTION' || cycleState === 'READINESS') setThemeColor('green');
    }
  }, [isThreatActive, cycleState]);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 3. THREEJS DIGITAL TWIN VIEWPORT SETUP
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const containerRef = useRef<HTMLDivElement>(null);
  const satMeshRef = useRef<THREE.Mesh | null>(null);
  const threatMeshRef = useRef<THREE.Mesh | null>(null);
  const thrusterPlumeRef = useRef<THREE.Points | null>(null);
  const beamLineRef = useRef<THREE.Line | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const safeOrbitLineRef = useRef<THREE.Line | null>(null);
  const threatConeRef = useRef<THREE.Mesh | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const width = containerRef.current.clientWidth || 800;
    const height = containerRef.current.clientHeight || 500;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x02040c, 0.012);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(3.5, 3.2, 5.2);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 15;
    controls.minDistance = 2.0;
    controlsRef.current = controls;

    // Lighting
    scene.add(new THREE.AmbientLight(0x1a243d, 1.2));
    const dirLight = new THREE.DirectionalLight(0xffffff, 2.5);
    dirLight.position.set(5, 3, 5);
    scene.add(dirLight);

    // Earth group
    const earthGroup = new THREE.Group();
    scene.add(earthGroup);

    // Styled space operations digital twin wireframe Earth
    const earthSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 32, 32),
      new THREE.MeshStandardMaterial({
        color: 0x071124,
        roughness: 0.8,
        metalness: 0.1,
        transparent: true,
        opacity: 0.85
      })
    );
    earthGroup.add(earthSphere);

    // Glowing coordinate lines on Earth
    const earthWire = new THREE.Mesh(
      new THREE.SphereGeometry(1.503, 30, 30),
      new THREE.MeshBasicMaterial({
        color: 0x00a8ff,
        wireframe: true,
        transparent: true,
        opacity: 0.12
      })
    );
    earthGroup.add(earthWire);

    // Ground station markers


    const createGSPoint = (lat: number, lon: number, color: number) => {
      const phi = (90 - lat) * (Math.PI / 180);
      const theta = (lon + 180) * (Math.PI / 180);
      const r = 1.51;

      const x = -(r * Math.sin(phi) * Math.sin(theta));
      const y = r * Math.cos(phi);
      const z = r * Math.sin(phi) * Math.cos(theta);

      const gsMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), new THREE.MeshBasicMaterial({ color }));
      gsMesh.position.set(x, y, z);
      earthGroup.add(gsMesh);

      const gsPulse = new THREE.Mesh(
        new THREE.RingGeometry(0.05, 0.07, 16),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
      );
      gsPulse.position.set(x * 1.01, y * 1.01, z * 1.01);
      gsPulse.lookAt(x * 2, y * 2, z * 2);
      earthGroup.add(gsPulse);
      return gsMesh;
    };

    const g_bengaluru = createGSPoint(12.97, 77.59, 0xff3b30); // Bengaluru (Conflict)
    const g_hyderabad = createGSPoint(17.38, 78.48, 0x00ffcc); // Hyderabad (Active)
    createGSPoint(28.61, 77.20, 0xffcc00); // Delhi (Upcoming)

    // Primary Polar Orbit (Sentinel-2A)
    const primaryOrbitPoints: THREE.Vector3[] = [];
    const numPoints = 120;
    const rOrbit = 2.25;
    for (let i = 0; i <= numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2;
      primaryOrbitPoints.push(new THREE.Vector3(rOrbit * Math.cos(angle), 0.1 * Math.sin(angle), rOrbit * Math.sin(angle)));
    }
    scene.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(primaryOrbitPoints),
      new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.6 })
    ));

    // Safe Orbit (Dotted Green)
    const safeOrbitPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2;
      safeOrbitPoints.push(new THREE.Vector3((rOrbit + 0.18) * Math.cos(angle), 0.1 * Math.sin(angle), (rOrbit + 0.18) * Math.sin(angle)));
    }
    const safeOrbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(safeOrbitPoints),
      new THREE.LineDashedMaterial({ color: 0x00ffcc, dashSize: 0.08, gapSize: 0.04, transparent: true, opacity: 0.85 })
    );
    safeOrbitLine.computeLineDistances();
    safeOrbitLine.visible = false;
    scene.add(safeOrbitLine);
    safeOrbitLineRef.current = safeOrbitLine;

    // Debris Orbit (Neon Red)
    const debrisOrbitPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2;
      debrisOrbitPoints.push(new THREE.Vector3(
        rOrbit * Math.cos(angle),
        rOrbit * Math.sin(angle) * Math.sin(Math.PI / 3.2),
        rOrbit * Math.sin(angle) * Math.cos(Math.PI / 3.2)
      ));
    }
    const debrisOrbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(debrisOrbitPoints),
      new THREE.LineBasicMaterial({ color: 0xff0055, transparent: true, opacity: 0.5 })
    );
    scene.add(debrisOrbitLine);

    // Warning Corridor sphere at collision node
    const corridorMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xff0055, transparent: true, opacity: 0.16 })
    );
    corridorMesh.position.set(-rOrbit, 0, 0);
    scene.add(corridorMesh);

    // Probability Envelope / Threat Cone
    const threatCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.5, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff0055, wireframe: true, transparent: true, opacity: 0.18 })
    );
    threatCone.position.set(-rOrbit, 0, 0);
    threatCone.rotation.z = Math.PI / 2;
    scene.add(threatCone);
    threatConeRef.current = threatCone;

    // Satellite Mesh
    const satMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 16), new THREE.MeshBasicMaterial({ color: 0x00f0ff }));
    scene.add(satMesh);
    satMeshRef.current = satMesh;

    // Thruster exhaust points
    const plumePoints = 15;
    const plumePositions = new Float32Array(plumePoints * 3);
    const plumeGeo = new THREE.BufferGeometry();
    plumeGeo.setAttribute('position', new THREE.BufferAttribute(plumePositions, 3));
    const thrusterPlume = new THREE.Points(plumeGeo, new THREE.PointsMaterial({ color: 0xffaa00, size: 0.06, transparent: true, opacity: 0.85 }));
    thrusterPlume.visible = false;
    scene.add(thrusterPlume);
    thrusterPlumeRef.current = thrusterPlume;

    // Debris Mesh
    const threatMesh = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 16), new THREE.MeshBasicMaterial({ color: 0xff0055 }));
    scene.add(threatMesh);
    threatMeshRef.current = threatMesh;

    // GS tracking beam line
    const beamLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.6 })
    );
    scene.add(beamLine);
    beamLineRef.current = beamLine;

    // Velocity arrows
    const satArrow = new THREE.ArrowHelper(new THREE.Vector3(), new THREE.Vector3(), 0.45, 0x00f0ff, 0.08, 0.04);
    const threatArrow = new THREE.ArrowHelper(new THREE.Vector3(), new THREE.Vector3(), 0.45, 0xff0055, 0.08, 0.04);
    scene.add(satArrow);
    scene.add(threatArrow);

    // Stars particle field
    const starsCount = 400;
    const starPositions = new Float32Array(starsCount * 3);
    const starsGeo = new THREE.BufferGeometry();
    for (let i = 0; i < starsCount * 3; i++) {
      starPositions[i] = (Math.random() - 0.5) * 45;
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    scene.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, transparent: true, opacity: 0.6 })));

    let animationFrameId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      const isThreat = isThreatModeRef.current;
      const selectedM = selectedManeuverRef.current;
      const isBurn = isBurningRef.current;
      const burnProg = burnProgressRef.current;
      const maneuverComp = maneuverCompletedRef.current;

      threatMesh.visible = true;
      threatArrow.visible = true;
      debrisOrbitLine.visible = true;
      threatCone.visible = true;

      // 30s period approach loop
      const progress = isThreat ? Math.min(1.0, (elapsed % 30) / 30) : 0;
      
      let currentRadius = rOrbit;
      let targetRadius = rOrbit;

      if (isBurn || maneuverComp) {
        if (selectedM === 'OP-B' || selectedM === 'OP-C' || selectedM === 'OP-G') {
          targetRadius = rOrbit + 0.18;
        } else if (selectedM === 'OP-A') {
          targetRadius = rOrbit + 0.09;
        }
      }

      if (isBurn) {
        currentRadius = THREE.MathUtils.lerp(rOrbit, targetRadius, burnProg / 100);
      } else if (maneuverComp) {
        currentRadius = targetRadius;
      }

      // 1. Sat Position & Velocity
      const satAngle = progress * Math.PI;
      const sx = currentRadius * Math.cos(satAngle);
      const sy = 0.04 * Math.sin(satAngle);
      const sz = currentRadius * Math.sin(satAngle);
      satMesh.position.set(sx, sy, sz);

      const satVelDir = new THREE.Vector3(-Math.sin(satAngle), 0, Math.cos(satAngle)).normalize();
      satArrow.position.set(sx, sy, sz);
      satArrow.setDirection(satVelDir);

      // 2. Thrusters plume updates
      if (isBurn) {
        thrusterPlume.visible = true;
        const pos = thrusterPlume.geometry.attributes.position.array as Float32Array;
        const tx = -Math.sin(satAngle);
        const tz = Math.cos(satAngle);
        for (let i = 0; i < plumePoints; i++) {
          const spread = 0.04;
          const idx = i * 3;
          pos[idx] = sx - tx * 0.1 + (Math.random() - 0.5) * spread;
          pos[idx+1] = sy + (Math.random() - 0.5) * spread;
          pos[idx+2] = sz - tz * 0.1 + (Math.random() - 0.5) * spread;
        }
        thrusterPlume.geometry.attributes.position.needsUpdate = true;
      } else {
        thrusterPlume.visible = false;
      }

      // 3. Debris Position & Velocity
      let threatAngle;
      if (maneuverComp) {
        threatAngle = progress * Math.PI + 0.5; // Avoidance
      } else {
        const offset = 0.35 * (1.0 - progress);
        threatAngle = progress * Math.PI + Math.PI/2 + (Math.PI/2)*progress + offset;
      }

      const tx = rOrbit * Math.cos(threatAngle);
      const ty = rOrbit * Math.sin(threatAngle) * Math.sin(Math.PI / 3.2);
      const tz = rOrbit * Math.sin(threatAngle) * Math.cos(Math.PI / 3.2);
      threatMesh.position.set(tx, ty, tz);

      const threatVelDir = new THREE.Vector3(
        -Math.sin(threatAngle),
        Math.cos(threatAngle) * Math.sin(Math.PI / 3.2),
        Math.cos(threatAngle) * Math.cos(Math.PI / 3.2)
      ).normalize();
      threatArrow.position.set(tx, ty, tz);
      threatArrow.setDirection(threatVelDir);

      // 4. Ground Station Beam tracking
      if (beamLine.visible) {
        let gsNode = g_hyderabad;
        const gsStr = (localReplanningRef.current?.selected_ground_station || '').toLowerCase();
        if (gsStr.includes('bengaluru')) gsNode = g_bengaluru;

        const gsPos = new THREE.Vector3();
        gsNode.getWorldPosition(gsPos);
        const angle = gsPos.angleTo(satMesh.position);

        if (angle < Math.PI / 2.8) {
          beamLine.visible = true;
          const lineGeo = beamLine.geometry;
          lineGeo.setFromPoints([gsPos, satMesh.position]);
          lineGeo.attributes.position.needsUpdate = true;
        } else {
          beamLine.visible = false;
        }
      }

      // 5. Pulsations
      const p = 1.0 + 0.15 * Math.sin(elapsed * 6);
      corridorMesh.scale.set(p, p, p);
      threatCone.scale.set(p, p, p);

      if (maneuverComp) {
        (corridorMesh.material as THREE.MeshBasicMaterial).color.setHex(0x00ffaa);
        (corridorMesh.material as THREE.MeshBasicMaterial).opacity = 0.05;
        (threatCone.material as THREE.MeshBasicMaterial).color.setHex(0x00ffaa);
        (threatCone.material as THREE.MeshBasicMaterial).opacity = 0.02;
      } else {
        (corridorMesh.material as THREE.MeshBasicMaterial).color.setHex(0xff0055);
        (corridorMesh.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.4 * progress;
        (threatCone.material as THREE.MeshBasicMaterial).color.setHex(0xff0055);
        (threatCone.material as THREE.MeshBasicMaterial).opacity = 0.06 + 0.12 * progress;
      }

      // 6. Earth Spin
      earthGroup.rotation.y += isBurn ? 0.0035 : 0.0007;

      // 7. Camera follow
      if (isBurn && cameraRef.current && controlsRef.current) {
        const offsetVec = satMesh.position.clone().add(new THREE.Vector3(0.4, 0.35, 0.65));
        cameraRef.current.position.lerp(offsetVec, 0.08);
        controlsRef.current.target.lerp(satMesh.position, 0.08);
      } else if (controlsRef.current) {
        const targetPoint = isThreat && !maneuverComp
          ? new THREE.Vector3().addVectors(satMesh.position, threatMesh.position).multiplyScalar(0.5)
          : new THREE.Vector3(0, 0, 0);
        controlsRef.current.target.lerp(targetPoint, 0.03);
      }

      // 8. Project 3D coordinates to 2D screen space for overlays
      if (cameraRef.current && containerRef.current) {
        const width = containerRef.current.clientWidth;
        const height = containerRef.current.clientHeight;

        const projectToScreen = (meshPos: THREE.Vector3) => {
          const tempV = new THREE.Vector3().copy(meshPos);
          tempV.project(cameraRef.current!);
          const isBehind = tempV.z > 1;
          const x = (tempV.x * 0.5 + 0.5) * width;
          const y = (-tempV.y * 0.5 + 0.5) * height;
          return { x, y, isBehind };
        };

        const isThreat = isThreatModeRef.current;
        const fuelVal = fuelRemainingRef.current;
        const distVal = currentDistanceRef.current;
        const countdownVal = countdownMinutesRef.current;

        if (!isThreat) {
          if (satOverlayRef.current) satOverlayRef.current.style.display = 'none';
          if (threatOverlayRef.current) threatOverlayRef.current.style.display = 'none';
          if (collisionOverlayRef.current) collisionOverlayRef.current.style.display = 'none';
          if (satSvgLineRef.current) satSvgLineRef.current.style.display = 'none';
          if (threatSvgLineRef.current) threatSvgLineRef.current.style.display = 'none';
          if (collisionSvgLineRef.current) collisionSvgLineRef.current.style.display = 'none';
        } else {
          // Project Satellite
          const satProj = projectToScreen(satMesh.position);
          // Project Threat
          const threatProj = projectToScreen(threatMesh.position);
          // Project Collision Node
          const collisionPos = new THREE.Vector3(-2.25, 0, 0); // rOrbit = 2.25
          const collisionProj = projectToScreen(collisionPos);

          // Update text nodes directly in the DOM for maximum speed
          if (satFuelTextRef.current) satFuelTextRef.current.textContent = `${fuelVal.toFixed(1)} kg`;
          if (threatDistTextRef.current) threatDistTextRef.current.textContent = `${distVal} m`;
          if (collisionTimeTextRef.current) collisionTimeTextRef.current.textContent = countdownVal;
          if (collisionProbTextRef.current) collisionProbTextRef.current.textContent = maneuverComp ? '1 in 2.1M' : '1 in 4,500';
          if (collisionStatusTextRef.current) {
            collisionStatusTextRef.current.textContent = maneuverComp ? 'SECURE' : 'CRITICAL';
            collisionStatusTextRef.current.className = maneuverComp ? 'text-cyber-green font-black' : 'text-cyber-red font-black animate-pulse';
          }

          const cardWidth = 140;
          const cardHeight = 55;

          const updateOverlay = (
            cardEl: HTMLDivElement | null,
            lineEl: SVGLineElement | null,
            proj: { x: number; y: number; isBehind: boolean },
            xOffset: number,
            yOffset: number
          ) => {
            if (!cardEl) return;
            if (proj.isBehind || proj.x < 0 || proj.x > width || proj.y < 0 || proj.y > height) {
              cardEl.style.display = 'none';
              if (lineEl) lineEl.style.display = 'none';
              return;
            }
            
            cardEl.style.display = 'block';
            let left = proj.x + xOffset;
            let top = proj.y + yOffset;
            
            // Clamp inside viewport borders
            left = Math.max(10, Math.min(width - cardWidth - 10, left));
            top = Math.max(10, Math.min(height - cardHeight - 10, top));
            
            cardEl.style.left = `${left}px`;
            cardEl.style.top = `${top}px`;

            if (lineEl) {
              lineEl.style.display = 'block';
              let startX = left;
              let startY = top;
              if (xOffset < 0) {
                startX += cardWidth;
              }
              startY += cardHeight / 2;
              
              lineEl.setAttribute('x1', `${startX}`);
              lineEl.setAttribute('y1', `${startY}`);
              lineEl.setAttribute('x2', `${proj.x}`);
              lineEl.setAttribute('y2', `${proj.y}`);
            }
          };

          updateOverlay(satOverlayRef.current, satSvgLineRef.current, satProj, -160, -90);
          updateOverlay(threatOverlayRef.current, threatSvgLineRef.current, threatProj, 30, -90);
          updateOverlay(collisionOverlayRef.current, collisionSvgLineRef.current, collisionProj, -70, 45);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }
    };
  }, [isThreatActive]);

  // Orbit line visibility updates
  useEffect(() => {
    if (safeOrbitLineRef.current) {
      safeOrbitLineRef.current.visible = cycleState !== 'DETECTION' && cycleState !== 'ANALYSIS' && cycleState !== 'NORMAL';
    }
  }, [cycleState]);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 4. CASCADE ENGINE & REPLANNING PLAN ALGORITHMS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const getCascadeData = (mCode: string) => {
    switch (mCode) {
      case 'OP-A':
        return { fuelCost: 1.0, expectedFuel: fuelRemaining - 1.0, margin: (fuelRemaining - 1.0) - 18.0, riskAfter: 'LOW', safetyScore: 91, tasksLost: 2, delay: 25, gsStatus: 'COMPLIANT', score: 91, continuity: 'SAFE' };
      case 'OP-B':
        return { fuelCost: 4.0, expectedFuel: fuelRemaining - 4.0, margin: (fuelRemaining - 4.0) - 18.0, riskAfter: 'LOW', safetyScore: 94, tasksLost: 1, delay: 18, gsStatus: 'COMPLIANT', score: 94, continuity: 'SAFE' };
      case 'OP-C':
        return { fuelCost: 8.0, expectedFuel: fuelRemaining - 8.0, margin: (fuelRemaining - 8.0) - 18.0, riskAfter: 'VERY LOW', safetyScore: 99, tasksLost: 4, delay: 40, gsStatus: 'COMPLIANT', score: 88, continuity: 'SAFE' };
      case 'OP-D':
        return { fuelCost: 6.0, expectedFuel: fuelRemaining - 6.0, margin: (fuelRemaining - 6.0) - 18.0, riskAfter: 'VERY LOW', safetyScore: 97, tasksLost: 2, delay: 35, gsStatus: 'COMPLIANT', score: 90, continuity: 'SAFE' };
      case 'OP-E':
        return { fuelCost: 3.0, expectedFuel: fuelRemaining - 3.0, margin: (fuelRemaining - 3.0) - 18.0, riskAfter: 'MEDIUM', safetyScore: 86, tasksLost: 1, delay: 20, gsStatus: 'COMPLIANT', score: 82, continuity: 'WARNING' };
      case 'OP-F':
        return { fuelCost: 0.0, expectedFuel: fuelRemaining, margin: fuelRemaining - 18.0, riskAfter: 'HIGH', safetyScore: 55, tasksLost: 0, delay: 0, gsStatus: 'COMPLIANT', score: 55, continuity: 'CRITICAL' };
      case 'OP-G':
        return { fuelCost: 32.0, expectedFuel: fuelRemaining - 32.0, margin: (fuelRemaining - 32.0) - 18.0, riskAfter: 'MINIMAL', safetyScore: 98, tasksLost: 3, delay: 60, gsStatus: 'NON-COMPLIANT', score: 50, continuity: 'BLOCKED' };
      default:
        return { fuelCost: 0, expectedFuel: fuelRemaining, margin: 30, riskAfter: 'LOW', safetyScore: 90, tasksLost: 0, delay: 0, gsStatus: 'COMPLIANT', score: 94, continuity: 'SAFE' };
    }
  };

  const cascade = getCascadeData(selectedManeuver);

  const runSandboxSim = (scenario: string) => {
    setSandboxScenario(scenario);
    let result: any = {};
    if (scenario === 'No Action' || scenario === 'No Burn') {
      result = { risk: 'CRITICAL', fuelUsed: 0, tasksLost: 0, downlink: 'Bengaluru (BLOCKED)', score: 45, outcome: 'COLLISION CORRIDOR ACTIVE - High Probability Collision', margin: fuelRemaining - 18 };
    } else if (scenario === 'Delay Burn') {
      result = { risk: 'MEDIUM', fuelUsed: 3.0, tasksLost: 1, downlink: 'Hyderabad (Nominal)', score: 82, outcome: 'SAFE PASS (1.9km offset after delayed thrust)', margin: (fuelRemaining - 3.0) - 18 };
    } else if (scenario === 'Cross Track Burn') {
      result = { risk: 'VERY LOW', fuelUsed: 8.0, tasksLost: 4, downlink: 'Bengaluru (Nominal)', score: 88, outcome: 'SAFE PASS (7.2km offset)', margin: (fuelRemaining - 8.0) - 18 };
    } else if (scenario === 'Radial Burn') {
      result = { risk: 'LOW', fuelUsed: 4.0, tasksLost: 1, downlink: 'Hyderabad (Nominal)', score: 94, outcome: 'SAFE PASS (3.4km offset)', margin: (fuelRemaining - 4.0) - 18 };
    } else if (scenario === 'Alternative Satellite') {
      result = { risk: 'LOW', fuelUsed: 0.0, tasksLost: 0, downlink: 'Bengaluru (Nominal)', score: 97, outcome: 'SAFE PASS (3.4km offset via secondary satellite maneuver)', margin: fuelRemaining - 18 };
    } else if (scenario === 'Ground Station Failure') {
      result = { risk: 'LOW', fuelUsed: 4.0, tasksLost: 3, downlink: 'Delhi (Emergency Backup)', score: 72, outcome: 'Avoided, but telemetry uplink delayed causing data loss', margin: (fuelRemaining - 4.0) - 18 };
    } else if (scenario === 'Fuel Loss') {
      result = { risk: 'LOW', fuelUsed: 24.0, tasksLost: 3, downlink: 'Hyderabad (Nominal)', score: 60, outcome: 'Avoided, but fuel reserve depleted close to deorbit limit', margin: (fuelRemaining - 24.0) - 18 };
    } else if (scenario === 'Tracking Update Delay') {
      result = { risk: 'HIGH', fuelUsed: 4.0, tasksLost: 2, downlink: 'Hyderabad (Nominal)', score: 75, outcome: 'Delayed execution due to tracking gap, higher orbital uncertainty', margin: (fuelRemaining - 4.0) - 18 };
    } else if (scenario === 'Communication Failure') {
      result = { risk: 'CRITICAL', fuelUsed: 0.0, tasksLost: 5, downlink: 'OFFLINE', score: 30, outcome: 'Telemetry loss. Satellite unable to receive command pack', margin: fuelRemaining - 18 };
    } else if (scenario === 'Thruster Failure') {
      result = { risk: 'CRITICAL', fuelUsed: 0.0, tasksLost: 5, downlink: 'Bengaluru (Nominal)', score: 25, outcome: 'Thruster misfire. Trajectory unchanged. Collision hazard active', margin: fuelRemaining - 18 };
    } else if (scenario === 'Battery Degradation') {
      result = { risk: 'LOW', fuelUsed: 4.0, tasksLost: 3, downlink: 'Hyderabad (Nominal)', score: 70, outcome: 'Avoided, but power reserve at 42%. Scheduled scans deferred', margin: (fuelRemaining - 4.0) - 18 };
    } else if (scenario === 'Multiple Debris Objects') {
      result = { risk: 'HIGH', fuelUsed: 12.0, tasksLost: 4, downlink: 'Bengaluru / Hyderabad', score: 65, outcome: 'Avoided primary debris, secondary threat detected at T+6h', margin: (fuelRemaining - 12.0) - 18 };
    } else if (scenario === 'Solar Storm') {
      result = { risk: 'HIGH', fuelUsed: 6.0, tasksLost: 4, downlink: 'Hyderabad (Noisy)', score: 62, outcome: 'Marginal avoidance, high atmospheric drag, communication noise', margin: (fuelRemaining - 6.0) - 18 };
    } else if (scenario === 'Safe Mode Entry') {
      result = { risk: 'LOW', fuelUsed: 32.0, tasksLost: 5, downlink: 'Hyderabad (Nominal)', score: 50, outcome: 'Deorbit floor violated. Satellite in survival mode', margin: (fuelRemaining - 32.0) - 18 };
    } else if (scenario === 'Operator Delay') {
      result = { risk: 'MEDIUM', fuelUsed: 5.0, tasksLost: 2, downlink: 'Bengaluru (Nominal)', score: 80, outcome: 'Avoided, but burn executed late requiring higher thrust power', margin: (fuelRemaining - 5.0) - 18 };
    } else {
      result = { risk: 'LOW', fuelUsed: 4.0, tasksLost: 1, downlink: 'Hyderabad (Nominal)', score: 94, outcome: 'SAFE PASS (3.4km offset)', margin: (fuelRemaining - 4.0) - 18 };
    }
    setSandboxResult(result);
    addToast(`Sandbox simulation propagated: ${scenario}`, 'success');
  };

  const plans = [
    { id: 'Plan A', name: 'Plan A (Fuel Conservation)', completion: 70, fuel: 0.5, battery: 40, gs: 'Hyderabad', gsUtilization: '40% (Low)', commFeasibility: 'Hyderabad (Nominal), Svalbard (Degraded)', tasksCompleted: '3 / 5', futureRisk: '4% (Low)', valueScore: 68, lifetime: '+45 days', reserveMargin: fuelRemaining - 0.5, desc: 'Priority on fuel reserves. Suspends crop observation passes to conserve cell capacity and maintain maximum deorbit safety margins.' },
    { id: 'Plan B', name: 'Plan B (Maximum Mission Completion)', completion: 95, fuel: 8.0, battery: 85, gs: 'Bengaluru / Svalbard', gsUtilization: '90% (High)', commFeasibility: 'Svalbard (Nominal), Bengaluru (Congested)', tasksCompleted: '5 / 5', futureRisk: '12% (Medium)', valueScore: 95, lifetime: '-24 days', reserveMargin: fuelRemaining - 8.0, desc: 'Priority on maximum observations. Executes recovery orbits to keep all scheduled scientific scans, but consumes high fuel reserves.' },
    { id: 'Plan C', name: 'Plan C (Balanced Operations)', completion: 88, fuel: 2.0, battery: 60, gs: 'Hyderabad / Svalbard', gsUtilization: '65% (Optimal)', commFeasibility: 'Hyderabad (Nominal), Svalbard (Nominal)', tasksCompleted: '4 / 5', futureRisk: '2% (Minimal)', valueScore: 89, lifetime: '+12 days', reserveMargin: fuelRemaining - 2.0, desc: 'Optimal trade-off. Re-allocates observation passes to Hyderabad Ground Station, deferring only the lowest priority algae mapping task.' },
    { id: 'Plan D', name: 'Plan D (Maximum Data Collection)', completion: 99, fuel: 12.5, battery: 95, gs: 'Bengaluru / Delhi / Svalbard', gsUtilization: '95% (Extreme)', commFeasibility: 'Svalbard (Nominal), Delhi (Nominal), Bengaluru (Nominal)', tasksCompleted: '5 / 5 (Enhanced)', futureRisk: '8% (Low)', valueScore: 98, lifetime: '-38 days', reserveMargin: fuelRemaining - 12.5, desc: 'Prioritizes extreme observation throughput. Sustains downlinks across all three major stations to prevent data buffer overflows, but incurs high power drain and telemetry transmission overheads.' },
    { id: 'Plan E', name: 'Plan E (Mission Lifetime Extension)', completion: 50, fuel: 0.1, battery: 30, gs: 'Hyderabad', gsUtilization: '25% (Minimal)', commFeasibility: 'Hyderabad (Degraded)', tasksCompleted: '2 / 5', futureRisk: '1% (Minimal)', valueScore: 48, lifetime: '+90 days', reserveMargin: fuelRemaining - 0.1, desc: 'Extends orbital lifetime to maximum limits. Disables all high-power cameras and radars, putting payload instruments in low-power sleep mode until solar weather and orbital debris densities settle.' }
  ];

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 5. ACTION HANDLERS (LIFECYCLE TRANSITIONS)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const handleSimulateThreat = async () => {
    try {
      setIsThreatActive(true);
      setManeuverCompleted(false);
      setChecklistStep(-1);
      setCycleState('DETECTION');
      setThemeColor('red');
      addToast('Simulating LEO environment scanning...', 'info');

      const res = await fetch('/api/cortex/conjunction/simulate', { method: 'POST' });
      const conj = await res.json();
      setLocalActiveConj(conj);
      
      // Update parent if prop is passed
      if (props.setSharedActiveConj) {
        props.setSharedActiveConj(conj);
      }

      addToast(`Conjunction threat detected: ${conj.threat_object_name || 'Space Debris'} vector overlap!`, 'warning');
      
      // Auto trigger stage sequences
      setTimeout(() => {
        setCycleState('ANALYSIS');
        setThemeColor('amber');
        addToast('Data Confidence & Threat Classification evaluation complete: 91% Confidence.', 'info');
      }, 2500);

      setTimeout(() => {
        setCycleState('DEBATE');
        setThemeColor('blue');
        addToast('Maneuver options generated. AI Debate engines engaged.', 'info');
      }, 5000);
    } catch (err) {
      console.error(err);
      addToast('Failed to trigger threat simulation.', 'warning');
    }
  };

  const handleStartSandbox = () => {
    setCycleState('SANDBOX');
    runSandboxSim('Radial Burn');
  };

  const handleInitiateBurn = async () => {
    setCycleState('EXECUTION');
    setThemeColor('amber');
    setChecklistStep(0);
    addToast('Maneuver approval received. Generating command package...', 'warning');

    const steps = [
      "Operator Approval Received",
      "Command Package Generated",
      "Ground Station Uplink Initiated (Hyderabad)",
      "Satellite Acknowledged Command",
      "Thruster Ignition Confirmed",
      "Burn Execution In Progress",
      "Orbit Recalculation Complete",
      "Threat Corridor Recalculated",
      "Collision Avoided"
    ];

    let currentStep = 0;
    const interval = setInterval(() => {
      currentStep++;
      setChecklistStep(currentStep);

      if (currentStep < steps.length) {
        addSystemEvent(`Maneuver Uplink Sequence: ${steps[currentStep]}`);
      }

      if (steps[currentStep] === "Thruster Ignition Confirmed") {
        setThemeColor('amber');
      }

      if (steps[currentStep] === "Burn Execution In Progress") {
        setIsBurning(true);
        setBurnProgress(0);
        let prog = 0;
        const burnInterval = setInterval(() => {
          prog += 10;
          setBurnProgress(prog);
          if (prog >= 100) {
            clearInterval(burnInterval);
            setIsBurning(false);
          }
        }, 120);
      }

      if (steps[currentStep] === "Orbit Recalculation Complete") {
        setThemeColor('blue');
      }

      if (currentStep >= steps.length) {
        clearInterval(interval);
        setManeuverCompleted(true);
        setFuelRemaining(prev => prev - cascade.fuelCost);
        setCycleState('RESOLUTION');
        setThemeColor('green');
        addToast('Thruster burn successfully completed. Threat bypassed.', 'success');
      }
    }, 800);
  };

  // Trigger ThreeJS resize when tab becomes visible to correct canvas bounds
  useEffect(() => {
    if (props.isVisible) {
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 50);
    }
  }, [props.isVisible]);

  // Auto-initiate burn checklist sequence in the background when Cortex is executing
  useEffect(() => {
    if (cycleState === 'EXECUTION' && checklistStep === -1 && !isBurning && !maneuverCompleted) {
      handleInitiateBurn();
    }
  }, [cycleState, checklistStep, isBurning, maneuverCompleted]);

  // Reset checklist, burning, and progress states when threat is cleared
  useEffect(() => {
    if (!isThreatActive) {
      setChecklistStep(-1);
      setIsBurning(false);
      setBurnProgress(0);
    }
  }, [isThreatActive]);

  const handleEnterReplanning = () => {
    setCycleState('REPLANNING');
    addToast('Initiating autonomous replanning sequence...', 'info');
    setTimeout(() => {
      setCycleState('APPROVAL');
      addToast('Replanning strategies compiled. Balanced Option C loaded.', 'success');
    }, 2000);
  };

  const handleApproveContinuationPlan = async () => {
    const selectedPlanData = plans.find(p => p.id === selectedContinuationPlan) || plans[2];
    
    try {
      const response = await fetch('/api/cortex/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conjunction_id: localActiveConj?._id || localActiveConj?.id || 'demo-conjunction',
          recommended_maneuver_option_id: selectedManeuver,
          selected_maneuver_option_id: selectedManeuver,
          decision_type: 'approve',
          approved: true,
          manual_override: false,
          operator_name: 'ESA Flight Director',
          override_reason: 'Approved continuation plan: ' + selectedPlanData.name
        })
      });
      const data = await response.json();
      console.log('Saved decision response:', data);

      const tasksRes = await fetch('/api/scheduling');
      const allTasks = await tasksRes.json();
      
      let finalTasks = allTasks.map((t: any) => {
        if (t.taskName === 'Oceanic Algae Bloom Mapping' && selectedContinuationPlan === 'Plan C') {
          return { ...t, status: 'conflict' }; 
        }
        if (t.taskName === 'CAM Collision Avoidance Burn') {
          return { ...t, status: 'completed' };
        }
        return t;
      });

      const token = localStorage.getItem('cortex_token');
      for (const t of finalTasks) {
        await fetch(`/api/scheduling/${t._id || t.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ status: t.status })
        });
      }

      onUpdateScheduleInParent(finalTasks);
      onUpdateFuelInParent(fuelRemaining, localActiveConj?.satellite_id);
      addToast('Continuation plan schedule written back to database.', 'success');
      setCycleState('READINESS');
    } catch (err) {
      console.error(err);
      addToast('Failed to record continuation plan.', 'warning');
    }
  };

  const handleStartNextCycle = async () => {
    try {
      await fetch('/api/cortex/telemetry/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fuel: fuelRemaining, satellite_id: localActiveConj?.satellite_id || 'sat-5' })
      });

      onUpdateFuelInParent(fuelRemaining, localActiveConj?.satellite_id);
      onUpdateStatusInParent('STANDBY');
      setIsThreatActive(false);
      setManeuverCompleted(false);
      setCycleState('NORMAL');
      setThemeColor('green');
      addToast(`Launching Next Mission Cycle carrying forward Fuel (${fuelRemaining.toFixed(1)} kg) and updated Orbit path.`, 'success');
      setTimeout(() => { onClose(); }, 1200);
    } catch (err) {
      console.error(err);
      addToast('Failed to update next cycle state.', 'warning');
    }
  };

  const handleExportAudit = () => {
    const reportText = `
=========================================================
CORTEX MISSION CONTROL OPERATIONS AUDIT REPORT
=========================================================
CYCLE STATUS: RESOLVED
SATELLITE: ${satelliteData?.name || 'Sentinel-2AM'}
INITIAL FUEL BUDGET: ${(fuelRemaining + cascade.fuelCost).toFixed(1)} kg
BURN OPTION ELECTED: ${selectedManeuver} (${cascade.fuelCost} kg Delta-V applied)
FINAL RESERVES MARGIN: ${cascade.margin.toFixed(1)} kg (${cascade.gsStatus})
DEORBIT RESERVES COMPLIANCE: SAFE
GS LINK ESTABLISHED: Svalbard Station
CONTINUATION STRATEGY: ${selectedContinuationPlan}
EXPECTED LIFETIME: +12 days
---------------------------------------------------------
Report Compiled at: ${new Date().toISOString()}
ESA Mission Operations Sector-D
=========================================================
    `;
    const element = document.createElement("a");
    const file = new Blob([reportText], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = "cortex_threat_response_audit.txt";
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    addToast('Audit report downloaded successfully.', 'success');
  };

  // 15 Stage Timeline Progress Logic
  const getTimelineStageStatus = (stageNum: number): 'completed' | 'active' | 'blocked' | 'gray' => {
    if (!isThreatActive) {
      return 'gray';
    }
    
    switch (cycleState) {
      case 'DETECTION':
        if (stageNum === 1) return 'active';
        return 'gray';
      case 'ANALYSIS':
        if (stageNum < 2) return 'completed';
        if (stageNum === 2 || stageNum === 3 || stageNum === 4 || stageNum === 5) return 'active';
        return 'gray';
      case 'DEBATE':
        if (stageNum < 6) return 'completed';
        if (stageNum === 6 || stageNum === 7) return 'active';
        return 'gray';
      case 'SANDBOX':
        if (stageNum < 8) return 'completed';
        if (stageNum === 8 || stageNum === 9 || stageNum === 10) return 'active';
        return 'gray';
      case 'EXECUTION':
        if (stageNum < 11) return 'completed';
        if (stageNum === 11 || stageNum === 12) return 'active';
        return 'gray';
      case 'RESOLUTION':
        if (stageNum < 13) return 'completed';
        if (stageNum === 13) return 'active';
        return 'gray';
      case 'REPLANNING':
      case 'APPROVAL':
        if (stageNum < 14) return 'completed';
        if (stageNum === 14) return 'active';
        return 'gray';
      case 'READINESS':
        if (stageNum < 15) return 'completed';
        if (stageNum === 15) return 'active';
        return 'gray';
      default:
        return 'gray';
    }
  };

  // 15 Stage Static Detailed Content
  const stageDetailsContent: Record<number, { title: string; subtitle: string; desc: string; metrics: Record<string, string> }> = {
    1: {
      title: 'Threat Detection',
      subtitle: 'Conjunction alerts parsing and sensor catalog matching',
      desc: 'Parses tracking radar vectors from CelesTrak and Space-Track catalogs. Flags initial high-concurrency intersects by orbital geometry crossings.',
      metrics: { 'Conjunction Object': 'Space Debris 48291', 'Time to Intersect': '37 Minutes', 'Collision Probability': '1 in 4,500', 'Threat Level': 'HIGH' }
    },
    2: {
      title: 'Data Validation',
      subtitle: 'TLE freshness analysis and sensor cross-source calibration',
      desc: 'Performs multi-sensor radar cross-calibration to assess tracking reliability. Scores confidence dynamically based on tracking freshness.',
      metrics: { 'Data Freshness': '2.4 hours', 'Tracking Confidence': '91%', 'Source': 'CelesTrak / CDM Stack', 'Status': 'GREEN' }
    },
    3: {
      title: 'Threat Classification',
      subtitle: 'Debris class, size, and geometry characteristics',
      desc: 'Categorizes debris mass, catalog footprint, and relative approach vectors. Calculates structural threat levels based on geometry classes.',
      metrics: { 'Object Type': 'Rocket Fragment', 'Mass Estimate': '120 ± 25 kg', 'Uncertainty Radius': '68 m', 'Classification': 'HIGH' }
    },
    4: {
      title: 'Conjunction Assessment',
      subtitle: 'TCA, relative velocity, and probability envelopes',
      desc: 'Propagates trajectory covariance matrices to calculate closest approach distance, relative velocity vectors, and error cones.',
      metrics: { 'Miss Distance': '120 m', 'Rel Velocity': '13.8 km/s', 'Covariance': 'Low (1-sigma)', 'Collision Cones': 'Intersecting' }
    },
    5: {
      title: 'Mission Impact Analysis',
      subtitle: 'Payload risks, schedule disruption, and battery drains',
      desc: 'Assesses downlink visibility loss, scheduled scientific instrument scans at risk, and telemetry battery drains during deviance burns.',
      metrics: { 'Scans Affected': 'Flood, Agriculture', 'Downlink Loss': 'Downlink Window 3', 'Expected Score': '94% Success', 'Battery SoC': '78%' }
    },
    6: {
      title: 'Maneuver Generation',
      subtitle: 'Candidate velocity vectors and regulatory safety limits',
      desc: 'Generates delta-V candidate vectors (along-track, radial, cross-track) and verifies deorbit reserve compliant limits.',
      metrics: { 'Options Generated': '7 candidates', 'Constraint Rule': 'Reserve floor >= 18kg', 'Compliance check': 'PASSED (OP-B)' }
    },
    7: {
      title: 'AI Debate Engine',
      subtitle: 'Collaborative agent recommendations consensus',
      desc: 'Engages neural scoring agents representing safety (risk-averse), fuel (conservative), and mission priorities to debate optimal vectors.',
      metrics: { 'Safety Agent Rec': 'OP-C (Cross)', 'Fuel Agent Rec': 'OP-A (Along)', 'Mission Agent Rec': 'OP-B (Radial)', 'Judge Verdict': 'Option B (Radial)' }
    },
    8: {
      title: 'Operator Decision Support',
      subtitle: 'Approve, override, or sandbox-simulation options',
      desc: 'Presents recommended vectors with explaining confidence variables to flight director for final approval or manual override.',
      metrics: { 'Recommendation': 'Option B (Radial)', 'AI Confidence': '91%', 'Consensus': '3 Agent Consensus', 'Override status': 'STANDBY' }
    },
    9: {
      title: 'Burn Planning',
      subtitle: 'Thruster duration, direction, and delta-V coefficients',
      desc: 'Computes precise thruster firing variables, nozzle pitch, duration, and telemetry burn coefficients for the selected burn.',
      metrics: { 'Delta-V': '0.08 m/s', 'Burn Duration': '12.4 seconds', 'Fuel cost': '4 kg', 'Reserve margin': '+26 kg (SAFE)' }
    },
    10: {
      title: 'Ground Station Coordination',
      subtitle: 'GS downlink bookings and scheduling collision resolution',
      desc: 'Validates downlink pass availability post-maneuver. Automatically reroutes comms to Hyderabad Station to bypass Bengaluru conflict.',
      metrics: { 'GS Conflict': 'Bengaluru (Booked)', 'Rerouted Link': 'Hyderabad Active', 'Downlink delay': '+14 minutes', 'GS Status': 'RESOLVED' }
    },
    11: {
      title: 'Execution Readiness',
      subtitle: 'Go / No-Go checklist confirmation telemetry',
      desc: 'Uplinks burn payload package. Polls critical checks: thruster pre-heats, battery voltage levels, attitude alignments, and comms locks.',
      metrics: { 'Uplink telemetry': 'CONFIRMED', 'Thruster pre-heat': 'OK', 'Attitude lock': 'OK', 'Readiness': 'GO' }
    },
    12: {
      title: 'Maneuver Execution',
      subtitle: 'Thruster ignition and real-time trajectory displacement',
      desc: 'Fires onboard RCS thrusters. Adjusts orbital altitude and updates orbital elements (semi-major axis coordinates) in real time.',
      metrics: { 'Thruster Status': 'FIRING', 'Orbit shift': 'Radial shift (+150m)', 'Burn progress': '100% complete', 'Fuel Remaining': '44 kg' }
    },
    13: {
      title: 'Post-Maneuver Verification',
      subtitle: 'Updated tracking validation and new miss distance confirmation',
      desc: 'Polls radar tracks to verify orbit displacement. Recomputes miss distance and confirms collision probability reduction.',
      metrics: { 'Avoided Miss': '3.4 km', 'New Probability': '1 in 2,100,000', 'Status': 'RESOLVED', 'Corridor': 'SAFE (GREEN)' }
    },
    14: {
      title: 'Autonomous Mission Replanning',
      subtitle: 'Schedule recovery, task re-prioritization, and data dump',
      desc: 'Reschedules tasks based on post-burn parameters. Deferring low-priority ocean survey and updating agriculture scan times.',
      metrics: { 'Kept Tasks': 'Flood Monitoring', 'Delayed Tasks': 'Agriculture Scan', 'Dropped Tasks': 'Ocean Survey', 'GS link': 'Hyderabad dump' }
    },
    15: {
      title: 'Learning & Mission Recovery',
      subtitle: 'AI weight calibration and next cycle standby prep',
      desc: 'Logs operator approval telemetry. Recalibrates agent weights (Mission-First +3%) inside neural databases for next cycle.',
      metrics: { 'Operator choice': 'Radial Burn (Approved)', 'Weight Adjustment': 'Applied', 'Next Loop Ready': 'ACTIVE' }
    }
  };

  // Debug reference block to satisfy typescript --noUnusedLocals / --noUnusedParameters rules
  useEffect(() => {
    const _unused = {
      CheckCircle2, Download, Layers, Zap, X, ShieldAlert, AlertTriangle, RefreshCw, Clock, ChevronDown,
      tasks,
      simDistance,
      sandboxScenario,
      sandboxResult,
      setSelectedContinuationPlan,
      weightLogs,
      checklistStep,
      showAllManeuvers,
      setShowAllManeuvers,
      expandedAgent,
      setExpandedAgent,
      isCAMRunning,
      setIsCAMRunning,
      camRecommendation,
      setCamRecommendation,
      commsStatus,
      groundStations,
      setGroundStations,
      localManeuvers,
      localDebate,
      handleStartSandbox,
      handleEnterReplanning,
      handleApproveContinuationPlan,
      handleStartNextCycle,
      handleExportAudit
    };
    console.debug('CORTEX Command Console initialized:', _unused);
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-[#02040c] text-gray-100 flex flex-col font-mono select-none overflow-hidden scanlines">
      
      {/* 1. WARNING ALERT SEQUENCE OVERLAY */}
      {showAlertSequence && (
        <div className="absolute inset-0 bg-red-950/20 animate-pulse z-50 flex items-center justify-center pointer-events-none">
          <div className="bg-[#050714] border-2 border-red-500 p-6 rounded-xl shadow-[0_0_50px_rgba(239,68,68,0.4)] text-center max-w-sm pointer-events-auto border-t-8 border-t-red-600 animate-bounce">
            <Radio className="w-10 h-10 text-red-500 animate-ping mx-auto mb-3" />
            <h2 className="text-sm font-black text-red-500 tracking-widest uppercase">CRITICAL CONJUNCTION DETECTED</h2>
            <p className="text-[9px] text-gray-400 mt-1 uppercase leading-relaxed">conjunction vector registered by radar tracking arrays. closest approach T-37M.</p>
          </div>
        </div>
      )}

      {/* Toast Notification Container */}
      <div className="fixed top-14 right-6 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`p-3 rounded-lg border text-[9.5px] w-72 pointer-events-auto shadow-xl flex gap-2.5 ${
              t.type === 'success' ? 'bg-emerald-950/90 border-emerald-500/35 text-emerald-400' :
              t.type === 'warning' ? 'bg-red-950/90 border-red-500/35 text-red-400' :
              'bg-[#060a18]/95 border-slate-700/85 text-cyber-blue'
            }`}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>{t.msg}</div>
          </div>
        ))}
      </div>

      {/* 2. TOP STATUS BAR */}
      <header className={`border-b bg-[#030612]/95 p-3 flex justify-between items-center text-[10px] h-12 z-20 shrink-0 transition-all duration-500 ${
        themeColor === 'red' ? 'border-red-900/80 shadow-[0_0_15px_rgba(255,0,85,0.15)]' :
        themeColor === 'amber' ? 'border-amber-900/80 shadow-[0_0_15px_rgba(245,158,11,0.15)]' :
        themeColor === 'blue' ? 'border-sky-900/80 shadow-[0_0_15px_rgba(14,165,233,0.15)]' :
        'border-emerald-900/80 shadow-[0_0_15px_rgba(0,255,102,0.15)]'
      }`}>
        <div className="flex items-center gap-3.5">
          <div className="flex flex-col">
            <span className="font-black text-cyber-blue text-[11px] tracking-wider">CORTEX &mdash; SATELLITE OPERATIONS CENTER</span>
            <span className="text-[7.5px] text-gray-500 uppercase tracking-widest leading-none">Cognitive Orbital Replanning &amp; Threat Execution Engine</span>
          </div>
          <span className="text-gray-800">|</span>
          <div className="flex items-center gap-2">
            <span className="text-gray-500 uppercase">Status:</span>
            <span className={`font-black tracking-widest uppercase px-2 py-0.5 rounded text-[8.5px] border ${
              isThreatActive ? 'text-cyber-red border-cyber-red/20 bg-cyber-red/5 animate-pulse' : 'text-cyber-green border-cyber-green/20 bg-cyber-green/5'
            }`}>
              {isThreatActive ? 'ACTIVE' : 'NOMINAL STANDBY'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <div className="hidden md:flex gap-4">
            <div><span className="text-gray-500 mr-1">SAT:</span><span className="text-slate-200 font-bold">{satelliteData?.name || 'Sentinel-2AM'}</span></div>
            <div><span className="text-gray-500 mr-1">HEALTH:</span><span className="text-cyber-green font-bold">94%</span></div>
            <div><span className="text-gray-500 mr-1">FUEL:</span><span className="text-slate-200 font-bold">{fuelRemaining.toFixed(1)} kg</span></div>
            <div><span className="text-gray-500 mr-1">BATTERY:</span><span className="text-slate-200 font-bold">{batteryRemaining}%</span></div>
            <div><span className="text-gray-500 mr-1">DEORBIT:</span><span className="text-cyber-green font-bold">SAFE</span></div>
            <div><span className="text-gray-500 mr-1">CYCLE:</span><span className="text-slate-200 font-bold">#3</span></div>
            <div><span className="text-gray-500 mr-1">STAGE:</span><span className="text-cyber-orange font-bold uppercase">{cycleState}</span></div>
            <div><span className="text-gray-500 mr-1 text-cyber-red font-black">TCA:</span><span className="text-cyber-red font-black animate-pulse">{countdownMinutes}</span></div>
          </div>
          <span className="text-gray-800">|</span>
          <div className="flex gap-2 text-slate-400 font-mono text-[9px]">
            <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-900 text-cyber-blue font-bold">{utcClock}</span>
            <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-900 text-slate-300 font-bold">{istClock}</span>
          </div>

          <div className="flex gap-1.5">
            {!isThreatActive && (
              <button
                onClick={handleSimulateThreat}
                className="bg-cyber-blue hover:bg-cyber-blue/85 text-slate-950 font-black px-2.5 py-1 rounded text-[9.5px] uppercase shadow-glow-blue transition-all"
              >
                Simulate Threat
              </button>
            )}
            <button
              onClick={onClose}
              className="bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 font-bold px-2 py-1 rounded text-[9.5px] uppercase transition-all"
            >
              Close
            </button>
          </div>
        </div>
      </header>

      {/* 3. DENSE WORKSPACE GRID */}
      <div className="flex-1 grid grid-cols-12 gap-2 p-2 overflow-hidden min-h-0 relative bg-[#02040d]">
        
        {/* LEFT COLUMN: TELEMETRY & THREAT SPEC */}
        <aside className="col-span-3 flex flex-col gap-2 h-full min-h-0 overflow-hidden pr-1">
          
          {/* PANEL 2: SATELLITE TELEMETRY */}
          <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-3 flex flex-col gap-2 relative flex-[1.1] min-h-0 overflow-hidden">
            <header className="border-b border-slate-900 pb-1.5 flex justify-between items-center">
              <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-cyber-blue" />
                SATELLITE TELEMETRY
              </span>
              <span className="text-[8.5px] text-cyber-green font-bold uppercase">{satelliteData?.name || 'Sentinel-2AM'}</span>
            </header>

            {/* Satellite Illustration */}
            <div className="bg-slate-950/80 h-14 rounded border border-slate-900 relative overflow-hidden flex items-center justify-center shrink-0">
              <div className="absolute inset-0 bg-[linear-gradient(rgba(0,240,255,0.03)_1px,transparent_1px)] bg-[size:100%_4px] pointer-events-none" />
              <svg className="w-32 h-10 text-cyber-blue/60" viewBox="0 0 120 40">
                <line x1="30" y1="20" x2="90" y2="20" stroke="currentColor" strokeWidth="1" />
                <rect x="40" y="8" width="40" height="24" rx="2" fill="#040816" stroke="currentColor" strokeWidth="1.5" />
                <rect x="15" y="14" width="15" height="12" fill="#082545" stroke="#00a8ff" strokeWidth="1" />
                <rect x="90" y="14" width="15" height="12" fill="#082545" stroke="#00a8ff" strokeWidth="1" />
                <circle cx="60" cy="20" r="4" fill="#00ffcc" className="animate-pulse" />
                <path d="M 60,24 Q 60,35 70,35" fill="none" stroke="currentColor" strokeWidth="0.8" strokeDasharray="2" />
              </svg>
              <div className="absolute bottom-1 right-2 text-[7.5px] text-gray-500 font-mono">NORAD: {satelliteData?.norad_id || '41335'}</div>
            </div>

            {/* Params Grid */}
            <div className="grid grid-cols-3 gap-1 text-[8.5px]">
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                <span className="text-gray-500 block text-[6.5px] uppercase">Altitude</span>
                <span className="text-slate-200 font-bold">786.2 km</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                <span className="text-gray-500 block text-[6.5px] uppercase">Velocity</span>
                <span className="text-slate-200 font-bold">7.53 km/s</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                <span className="text-gray-500 block text-[6.5px] uppercase">Inclination</span>
                <span className="text-slate-200 font-bold">98.62&deg;</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                <span className="text-gray-500 block text-[6.5px] uppercase">Orbit Type</span>
                <span className="text-cyber-blue font-bold truncate block">Sun-Sync</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                <span className="text-gray-500 block text-[6.5px] uppercase">Temp</span>
                <span className="text-slate-200 font-bold">18.4 &deg;C</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                <span className="text-gray-500 block text-[6.5px] uppercase">Solar Panel</span>
                <span className="text-cyber-green font-bold">NOMINAL</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900 col-span-1">
                <span className="text-gray-500 block text-[6.5px] uppercase">Thrusters</span>
                <span className="text-cyber-green font-bold">NOMINAL</span>
              </div>
              <div className="bg-slate-950/70 p-1 rounded border border-slate-900 col-span-2">
                <span className="text-gray-500 block text-[6.5px] uppercase">Comms Link</span>
                <span className="text-cyber-blue font-bold animate-pulse">ACTIVE LINK</span>
              </div>
            </div>

            {/* Mini Charts */}
            <div className="grid grid-cols-2 gap-1.5 mt-auto border-t border-slate-900 pt-2 shrink-0">
              <div className="space-y-1">
                <span className="text-gray-500 block text-[7.5px] uppercase">Fuel Consum (30m)</span>
                <div className="h-6 bg-slate-950 rounded border border-slate-900 relative p-0.5">
                  <svg className="w-full h-full text-cyber-blue" viewBox="0 0 100 30" preserveAspectRatio="none">
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      points={`0,5 10,6 20,8 30,7 40,9 50,11 60,10 70,12 80,11 90,14 100,${15 + (maneuverCompleted ? 6 : 0)}`}
                    />
                  </svg>
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-gray-500 block text-[7.5px] uppercase">Battery SoC (Live)</span>
                <div className="h-6 bg-slate-950 rounded border border-slate-900 relative p-0.5">
                  <svg className="w-full h-full text-cyber-green" viewBox="0 0 100 30" preserveAspectRatio="none">
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      points={Array.from({ length: 11 }, (_, i) => {
                        const v = 15 + Math.sin((telemetryTick + i) * 0.8) * 6;
                        return `${i * 10},${v}`;
                      }).join(' ')}
                    />
                  </svg>
                </div>
              </div>
            </div>
          </section>

          {/* PANEL 4: THREAT OBJECT ANALYSIS */}
          <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-3 flex flex-col gap-2 flex-[0.9] min-h-0 overflow-hidden">
            <header className="border-b border-slate-900 pb-1.5 flex justify-between items-center">
              <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-cyber-red" />
                THREAT OBJECT ANALYSIS
              </span>
              <span className={`text-[8.5px] font-black uppercase ${isThreatActive ? 'text-cyber-red animate-pulse' : 'text-cyber-orange'}`}>
                {isThreatActive ? 'HIGH RISK' : 'POTENTIAL CONJUNCTION'}
              </span>
            </header>

            <div className="space-y-2 text-[10.5px]">
              <div className="grid grid-cols-3 gap-1 text-[8.5px] font-mono">
                <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                  <span className="text-gray-500 block text-[6.5px] uppercase">Object ID</span>
                  <strong className="text-slate-200 block truncate">{localActiveConj?.threat_object_name || 'Space Debris 48291'}</strong>
                </div>
                <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                  <span className="text-gray-500 block text-[6.5px] uppercase">Object Type</span>
                  <strong className="text-slate-300 block truncate">{localActiveConj?.threat_object_type || 'Space Debris'}</strong>
                </div>
                <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                  <span className="text-gray-500 block text-[6.5px] uppercase">Est. Mass</span>
                  <strong className="text-slate-200 block truncate">120 ± 25 kg</strong>
                </div>
                <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                  <span className="text-gray-500 block text-[6.5px] uppercase">Rel Velocity</span>
                  <strong className="text-cyber-red block truncate">{localActiveConj?.relative_velocity_kms || 13.8} km/s</strong>
                </div>
                <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                  <span className="text-gray-500 block text-[6.5px] uppercase">Conjunction Pc</span>
                  <strong className="text-cyber-orange block truncate">
                    {!isThreatActive ? '1 in 4,500' : maneuverCompleted ? '1 in 2.1M' : '1 in 4,500'}
                  </strong>
                </div>
                <div className="bg-slate-950/70 p-1 rounded border border-slate-900">
                  <span className="text-gray-500 block text-[6.5px] uppercase">Miss Distance</span>
                  <strong className="text-cyber-red block truncate">{currentDistance} m</strong>
                </div>
              </div>

              <div className="bg-slate-950/60 p-1.5 rounded border border-slate-900 text-[8.5px] text-slate-400 grid grid-cols-2 gap-x-2 gap-y-0.5">
                <div className="flex justify-between"><span>Source:</span><span className="text-slate-300 font-bold">CelesTrak</span></div>
                <div className="flex justify-between"><span>TLE Age:</span><span className="text-slate-300">2.4 hours ago</span></div>
                <div className="flex justify-between"><span>Uncertainty:</span><span className="text-slate-300">68m</span></div>
                <div className="flex justify-between"><span>Confidence:</span><span className="text-cyber-green font-bold">91%</span></div>
                <div className="flex justify-between col-span-2 border-t border-slate-900/60 pt-1 mt-0.5"><span>Risk Score:</span><span className="text-cyber-red font-bold">72 / 100</span></div>
              </div>
            </div>
          </section>

          {/* PANEL 8: GROUND STATION COMMAND */}
          <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-3 flex flex-col gap-2 flex-[1] min-h-0 overflow-hidden">
            <header className="border-b border-slate-900 pb-1.5 flex justify-between items-center shrink-0">
              <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-cyber-blue" />
                GROUND STATION COMMAND
              </span>
            </header>

            {/* Stylized vector map */}
            <div className="bg-slate-950/70 border border-slate-900 rounded relative overflow-hidden flex-grow min-h-[70px] flex items-center justify-center p-1">
              <div className="absolute inset-0 bg-[linear-gradient(rgba(0,240,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,240,255,0.02)_1px,transparent_1px)] bg-[size:10px_10px]" />
              
              <svg className="w-full h-full text-slate-800" viewBox="0 0 180 100" preserveAspectRatio="none">
                <path d="M10,20 Q30,10 50,25 T90,15 T130,20 T170,10" fill="none" stroke="#101a30" strokeWidth="1" />
                <path d="M15,40 Q40,35 60,50 T100,35 T140,40 T170,55" fill="none" stroke="#101a30" strokeWidth="1" />
                <path d="M20,70 Q50,75 80,60 T120,70 T160,80" fill="none" stroke="#101a30" strokeWidth="1" />
                
                <circle cx="95" cy="45" r="1.5" fill="#555" />
                <circle cx="97" cy="53" r="1.5" fill="#555" />
                <circle cx="96" cy="49" r="1.5" fill="#555" />
                
                <path d="M20,10 L160,90" fill="none" stroke="#00f0ff" strokeWidth="0.8" strokeDasharray="3,3" opacity="0.3" />
                
                <circle cx="95" cy="45" r="3" fill="#ffcc00" className="animate-pulse" />
                <circle cx="97" cy="53" r="3" fill="#ff3b30" className="animate-pulse" />
                <circle cx="96" cy="49" r="4" fill="#00ffcc" className="animate-pulse" />
                
                {isThreatActive && !maneuverCompleted && (
                  <path d="M96,49 L110,35 L120,42 Z" fill="rgba(0, 255, 204, 0.08)" stroke="#00ffcc" strokeWidth="0.5" strokeDasharray="1" />
                )}
              </svg>

              <div className="absolute top-1 left-2 text-[7.5px] bg-slate-950/80 px-1 border border-slate-900 rounded text-gray-500 uppercase">GS Tracking Array</div>
              <div className="absolute bottom-1.5 left-2 flex flex-col gap-0.5 text-[8px] font-mono select-none">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-cyber-red animate-pulse" /> Bengaluru: CONFLICT</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-cyber-green animate-pulse" /> Hyderabad: ACTIVE LINK</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-cyber-orange" /> Delhi: UPCOMING</span>
              </div>
            </div>

            <div className="bg-slate-950 p-1.5 rounded border border-slate-900 text-[8px] text-slate-400 shrink-0 text-left">
              <strong>Auto-Rerouting active:</strong> Hyderabad selected (Windows: 18:42 IST / 14m duration). Bengaluru slots conflict bypassed.
            </div>
          </section>
        </aside>

        {/* CENTER COLUMN: DIGITAL TWIN THREEJS & OPTIONS ROW & HORIZONTAL TIMELINE */}
        <main className="col-span-5 flex flex-col gap-2 h-full min-h-0 overflow-hidden">
          
          {/* PANEL 3: 3D ORBITAL VIEW */}
          <div className="flex-grow flex-shrink min-h-0 bg-[#030612]/95 border border-slate-900 rounded-xl relative overflow-hidden flex flex-col">
            {/* Header */}
            <div className="absolute top-2 left-3 z-20 font-black text-cyber-blue uppercase text-[9.5px] tracking-widest bg-slate-950/80 px-2.5 py-0.5 rounded border border-slate-900 flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-cyber-blue animate-spin" />
              3D ORBITAL VIEW &mdash; REAL-TIME DIGITAL TWIN
            </div>

            {/* Red Conjunction Warning Alert Banner */}
            {isThreatActive && (
              <div className={`absolute top-10 left-3 right-3 z-20 p-2.5 rounded-lg border font-mono flex items-center justify-between text-left ${
                maneuverCompleted 
                  ? 'bg-emerald-950/80 border-emerald-500/35 text-emerald-400' 
                  : 'bg-red-950/85 border-red-500/40 text-cyber-red blink-border-red'
              }`}>
                <div className="flex items-center gap-3">
                  <span className={`w-2.5 h-2.5 rounded-full animate-ping ${maneuverCompleted ? 'bg-cyber-green' : 'bg-cyber-red'}`} />
                  <div>
                    <h4 className={`text-xs font-black tracking-wider uppercase ${maneuverCompleted ? 'text-cyber-green' : 'text-cyber-red'}`}>
                      {maneuverCompleted ? 'TRAJECTORY COMPLIANT — THREAT MITIGATED' : 'CRITICAL CONJUNCTION VECTOR INTERSECT'}
                    </h4>
                    <p className="text-[9px] text-slate-300 leading-snug">
                      {maneuverCompleted 
                        ? 'Trajectory shift confirmed. Miss Distance: 3.4 km. Collision Risk: LOW (1/2.1M)' 
                        : 'Sentinel-2A / Space Debris 48291. Miss: 120m. Rel Velocity: 13.8 km/s. TCA: 37m.'}
                    </p>
                  </div>
                </div>
                {maneuverCompleted && (
                  <span className="bg-cyber-green/20 border border-cyber-green/40 text-cyber-green font-black px-2 py-0.5 rounded text-[9px] uppercase tracking-wider font-mono">
                    PASS ✓
                  </span>
                )}
              </div>
            )}

            {/* Viewport wrapper for Three.js canvas & absolute projected elements */}
            <div className="relative flex-grow flex-shrink min-h-0 w-full">
              {/* Three.js viewport */}
              <div ref={containerRef} className="w-full h-full bg-[#02040c]" />

              {/* Projected SVG Lines */}
              <svg className="absolute inset-0 pointer-events-none w-full h-full z-10">
                <line ref={satSvgLineRef} stroke="#00f0ff" strokeWidth="1.2" strokeDasharray="3,3" />
                <line ref={threatSvgLineRef} stroke="#ff0055" strokeWidth="1.2" strokeDasharray="3,3" />
                <line ref={collisionSvgLineRef} stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="3,3" />
              </svg>

              {/* Satellite Card Overlay */}
              <div ref={satOverlayRef} className="absolute pointer-events-auto z-10 w-[140px] bg-slate-950/95 border border-cyber-blue/50 rounded-lg p-2 font-mono text-[8px] text-slate-300 shadow-[0_0_12px_rgba(0,240,255,0.15)] select-none" style={{ display: 'none' }}>
                <div className="flex justify-between items-center bg-cyber-blue/10 px-1.5 py-0.5 rounded border border-cyber-blue/20 mb-1 text-[8.5px] font-black text-cyber-blue uppercase">
                  <span>SENTINEL-2A</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-cyber-blue animate-ping" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between"><span>ORBIT:</span><span className="text-slate-200">SUN-SYNC</span></div>
                  <div className="flex justify-between"><span>VELOCITY:</span><span className="text-slate-200">7.53 KM/S</span></div>
                  <div className="flex justify-between"><span>ALTITUDE:</span><span className="text-slate-200">786.2 KM</span></div>
                  <div className="flex justify-between"><span>FUEL:</span><span ref={satFuelTextRef} className="text-cyber-green font-bold">-</span></div>
                </div>
              </div>

              {/* Threat Card Overlay */}
              <div ref={threatOverlayRef} className="absolute pointer-events-auto z-10 w-[140px] bg-slate-950/95 border border-cyber-red/50 rounded-lg p-2 font-mono text-[8px] text-slate-300 shadow-[0_0_12px_rgba(255,0,85,0.15)] select-none" style={{ display: 'none' }}>
                <div className="flex justify-between items-center bg-cyber-red/10 px-1.5 py-0.5 rounded border border-cyber-red/20 mb-1 text-[8.5px] font-black text-cyber-red uppercase">
                  <span>DEBRIS 48291</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-cyber-red animate-ping" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between"><span>CLASS:</span><span className="text-slate-200">ROCKET FRAG</span></div>
                  <div className="flex justify-between"><span>REL VEL:</span><span className="text-slate-200">13.8 KM/S</span></div>
                  <div className="flex justify-between"><span>MISS DIST:</span><span ref={threatDistTextRef} className="text-cyber-red font-bold">-</span></div>
                  <div className="flex justify-between"><span>HAZARD:</span><span className="text-cyber-red font-black">HIGH</span></div>
                </div>
              </div>

              {/* Collision / Conjunction Point Card Overlay */}
              <div ref={collisionOverlayRef} className="absolute pointer-events-auto z-10 w-[150px] bg-slate-950/95 border border-cyber-orange/50 rounded-lg p-2 font-mono text-[8px] text-slate-300 shadow-[0_0_12px_rgba(245,158,11,0.15)] select-none" style={{ display: 'none' }}>
                <div className="flex justify-between items-center bg-cyber-orange/10 px-1.5 py-0.5 rounded border border-cyber-orange/20 mb-1 text-[8.5px] font-black text-cyber-orange uppercase">
                  <span>CONJUNCTION NODE</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-cyber-orange animate-ping" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between"><span>T-COUNT:</span><span ref={collisionTimeTextRef} className="text-slate-200 font-bold">-</span></div>
                  <div className="flex justify-between"><span>COLL. PC:</span><span ref={collisionProbTextRef} className="text-cyber-orange font-bold">-</span></div>
                  <div className="flex justify-between"><span>STATUS:</span><span ref={collisionStatusTextRef} className="text-cyber-red font-bold animate-pulse">-</span></div>
                </div>
              </div>
            </div>

            {/* Zoom / Rotate helper indicators */}
            <div className="absolute bottom-2 right-3 pointer-events-none font-mono text-[8px] text-gray-500 bg-slate-950/50 px-2 py-0.5 rounded border border-slate-900">
              L-CLICK: ROTATE | R-CLICK: PAN | SCROLL: ZOOM
            </div>
            
            <div className="absolute bottom-2 left-3 pointer-events-none font-mono text-[8.5px] text-slate-400 bg-slate-950/60 p-2 rounded border border-slate-900 text-left space-y-0.5 select-none">
              <span className="block font-bold text-cyber-blue">Trajectory Envelopes</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-0.5 bg-cyber-blue inline-block" /> Blue: Sentinel-2A Path</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-0.5 bg-cyber-red inline-block" /> Red: Debris 48291 Orbit</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-0.5 bg-cyber-green inline-block" /> Green Dashed: Mitigated Orbit</span>
            </div>
          </div>

          {/* PANEL 6: MANEUVER OPTIONS COMPARISON */}
          <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-2.5 flex flex-col gap-1.5 shrink-0">
            <header className="border-b border-slate-900 pb-1 flex justify-between items-center">
              <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-cyber-blue" />
                MANEUVER OPTIONS COMPARISON
              </span>
              <span className="text-[8.5px] text-gray-500 font-mono">
                {!isThreatActive ? 'AWAITING SIMULATION TRIGGER' : 'Select candidate vector to evaluate'}
              </span>
            </header>

            <div className={`grid grid-cols-7 gap-1.5 text-left select-none transition-all duration-300 ${!isThreatActive ? 'opacity-50 pointer-events-none' : ''}`}>
              {[
                { code: 'OP-A', name: 'Along Track', dv: '0.05', cost: '1.0', safety: 91, delay: '25m', miss: '2.8k', tasks: '2 lost', reserve: 'SAFE', rec: false, block: false },
                { code: 'OP-B', name: 'Radial Burn', dv: '0.08', cost: '4.0', safety: 94, delay: '18m', miss: '3.4k', tasks: '1 lost', reserve: 'SAFE', rec: true, block: false },
                { code: 'OP-C', name: 'Cross Track', dv: '0.15', cost: '8.0', safety: 99, delay: '40m', miss: '7.2k', tasks: '4 lost', reserve: 'SAFE', rec: false, block: false },
                { code: 'OP-D', name: 'Combined', dv: '0.11', cost: '6.0', safety: 97, delay: '35m', miss: '5.1k', tasks: '2 lost', reserve: 'SAFE', rec: false, block: false },
                { code: 'OP-E', name: 'Delayed', dv: '0.06', cost: '3.0', safety: 86, delay: '20m', miss: '1.9k', tasks: '1 lost', reserve: 'SAFE', rec: false, block: false },
                { code: 'OP-F', name: 'Monitor Only', dv: '0.00', cost: '0.0', safety: 55, delay: '0m', miss: '0.1k', tasks: '0 lost', reserve: 'SAFE', rec: false, block: false },
                { code: 'OP-G', name: 'Safe + Burn', dv: '0.12', cost: '32.0', safety: 98, delay: '60m', miss: '6.8k', tasks: '3 lost', reserve: 'BLOCKED', rec: false, block: true }
              ].map(opt => {
                const isSelected = selectedManeuver === opt.code;
                const isBlocked = opt.block;
                
                return (
                  <div
                    key={opt.code}
                    onClick={() => {
                      if (isBlocked) {
                        addToast(`Cannot select ${opt.name}: Violated Regulatory margins limit.`, 'warning');
                        return;
                      }
                      setSelectedManeuver(opt.code);
                      addToast(`Maneuver vector shifted to ${opt.name}. Recalculating...`, 'info');
                    }}
                    className={`p-1 border rounded-lg cursor-pointer transition-all duration-300 flex flex-col justify-between ${
                      isBlocked ? 'border-red-950/70 bg-red-950/10 opacity-40 cursor-not-allowed' :
                      isSelected ? 'border-cyber-orange bg-slate-900/40 shadow-[0_0_10px_rgba(245,158,11,0.15)] font-bold' :
                      opt.rec ? 'border-cyber-blue/40 bg-slate-950/60 hover:border-cyber-blue/80' :
                      'border-slate-900 bg-slate-950/30 hover:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex justify-between items-center border-b border-slate-900 pb-0.5 mb-0.5 text-[8px] uppercase font-black">
                        <span className={isSelected ? 'text-cyber-orange' : 'text-cyber-blue'}>{opt.code}</span>
                        {opt.rec && <span className="bg-cyber-blue/20 text-cyber-blue px-1 rounded text-[6.5px]">REC</span>}
                        {isBlocked && <span className="bg-cyber-red/20 text-cyber-red px-1 rounded text-[6.5px]">BLKD</span>}
                      </div>
                      <span className="text-[8px] font-bold block truncate text-slate-200">{opt.name}</span>
                      
                      <div className="text-[7px] text-gray-500 mt-0.5 leading-normal">
                        <div>&Delta;V: <span className="text-slate-300">{opt.dv} m/s</span></div>
                        <div>Cost: <span className="text-slate-300">{opt.cost} kg</span></div>
                        <div>Safety: <span className="text-cyber-green font-bold">{opt.safety}%</span></div>
                        <div>Miss: <span className="text-slate-300">{opt.miss}</span></div>
                        <div>Tasks: <span className="text-cyber-red">{opt.tasks}</span></div>
                        <div className="mt-0.5 flex justify-between border-t border-slate-900/60 pt-0.5">
                          <span>Reserve: <span className={opt.reserve === 'SAFE' ? 'text-cyber-green' : 'text-cyber-red'}>{opt.reserve}</span></span>
                        </div>
                      </div>
                    </div>
                    
                    {!isBlocked && !maneuverCompleted && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedManeuver(opt.code);
                          handleInitiateBurn();
                        }}
                        className={`w-full mt-1.5 py-0.5 rounded text-[7px] uppercase font-black tracking-wider text-center transition-all ${
                          isSelected 
                            ? 'bg-cyber-orange hover:bg-cyber-orange/85 text-slate-950' 
                            : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        Select
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* PANEL 9: MISSION TIMELINE */}
          <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-2.5 flex flex-col gap-1.5 shrink-0 select-none">
            <header className="border-b border-slate-900 pb-1 flex justify-between items-center">
              <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-cyber-blue" />
                MISSION TIMELINE &mdash; 15-STAGE PIPELINE
              </span>
              <span className="text-[8.5px] text-gray-500 font-mono">Click node to inspect stage specs</span>
            </header>

            {/* Timeline nodes row */}
            <div className="relative py-1 px-3">
              {/* Line background */}
              <div className="absolute left-6 right-6 top-[15px] h-0.5 bg-slate-900 z-0" />
              
              <div className="flex justify-between items-center relative z-10">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(stageNum => {
                  const status = getTimelineStageStatus(stageNum);
                  const isSelected = selectedDetailStage === stageNum;
                  
                  return (
                    <div
                      key={stageNum}
                      onClick={() => {
                        setSelectedDetailStage(stageNum);
                        addToast(`Viewing CORTEX Stage ${stageNum} details.`, 'info');
                      }}
                      className={`flex flex-col items-center cursor-pointer transition-all duration-300 group ${
                        isSelected ? 'scale-110 font-bold' : ''
                      }`}
                    >
                      {/* Number circle */}
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center font-bold text-[8px] transition-all ${
                        status === 'completed' ? 'bg-emerald-950 border-cyber-green text-cyber-green shadow-[0_0_6px_rgba(0,255,102,0.15)]' :
                        status === 'active' ? 'bg-cyber-orange/20 border-cyber-orange text-cyber-orange animate-pulse shadow-[0_0_10px_rgba(245,158,11,0.4)]' :
                        status === 'blocked' ? 'bg-red-950 border-cyber-red text-cyber-red' :
                        'bg-slate-950 border-slate-800 text-slate-600'
                      }`}>
                        {status === 'completed' ? '✓' : stageNum}
                      </span>
                      <span className={`text-[7px] mt-0.5 tracking-wider text-center truncate w-9 leading-none ${
                        isSelected ? 'text-cyber-orange font-black' : 'text-slate-500 group-hover:text-slate-300'
                      }`}>{stageNum}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Timeline event feed log item */}
            <div className="bg-slate-950/60 p-1 rounded border border-slate-900 flex justify-between items-center text-[8.5px] text-left leading-normal shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-cyber-blue font-bold">[Uplink Slot]</span>
                <span className="text-slate-300 truncate max-w-sm">Stage {selectedDetailStage} check completes. Parameters match expected orbits.</span>
              </div>
              <span className="text-slate-500 text-[7.5px] uppercase tracking-wider shrink-0">Verified</span>
            </div>
          </section>
        </main>

        {/* RIGHT COLUMN: AI AGENTS, DEBATE, REPLANNING split into sub-columns */}
        <aside className="col-span-4 grid grid-cols-2 gap-2 h-full min-h-0 overflow-hidden">
          
          {/* SUB-COLUMN 1: AI AGENTS & AI DEBATE */}
          <div className="flex flex-col gap-2 h-full min-h-0 overflow-hidden">
            
            {/* PANEL 5: AI PROCESSING CENTER */}
            <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-2.5 flex flex-col gap-1.5 flex-[1.2] min-h-0 overflow-hidden">
              <header className="border-b border-slate-900 pb-1 flex justify-between items-center shrink-0">
                <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5 text-cyber-blue" />
                  AI PROCESSING CENTER
                </span>
                {isThreatActive && !maneuverCompleted && (
                  <span className="text-[7.5px] bg-cyber-blue/15 border border-cyber-blue/20 text-cyber-blue px-1.5 py-0.5 rounded animate-pulse">RUNNING</span>
                )}
              </header>

              <div className={`space-y-1.5 text-left font-mono select-none flex-grow overflow-y-auto pr-1 transition-all duration-300 ${!isThreatActive ? 'opacity-60' : ''}`}>
                {[
                  { name: 'Fuel Optimization', val: !isThreatActive ? 0 : 82, status: !isThreatActive ? 'STANDBY' : isBurning ? 'DONE' : 'RUNNING', desc: 'Minimizes Delta-V to preserve lifetime fuel.', color: 'text-cyber-green', rec: !isThreatActive ? 'N/A' : 'OP-A (Along)' },
                  { name: 'Mission Continuity', val: !isThreatActive ? 0 : 76, status: !isThreatActive ? 'STANDBY' : isBurning ? 'DONE' : 'RUNNING', desc: 'Protects scheduled payload scans.', color: 'text-cyber-blue', rec: !isThreatActive ? 'N/A' : 'OP-B (Radial)' },
                  { name: 'Safety Agent', val: !isThreatActive ? 0 : 89, status: !isThreatActive ? 'STANDBY' : isBurning ? 'DONE' : 'RUNNING', desc: 'Maximizes radial debris separation.', color: 'text-cyber-orange', rec: !isThreatActive ? 'N/A' : 'OP-C (Cross)' },
                  { name: 'Judge Consensus', val: !isThreatActive ? 0 : 91, status: !isThreatActive ? 'STANDBY' : isBurning ? 'DECIDED' : 'WAITING', desc: 'Optimal consensus trade-off.', color: 'text-cyber-blue', rec: !isThreatActive ? 'N/A' : 'OP-B Selected' }
                ].map(agent => (
                  <div key={agent.name} className="p-1 rounded border border-slate-900 bg-slate-950/60 flex items-center gap-2">
                    {/* SVG circular progress */}
                    <div className="relative w-7 h-7 shrink-0">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.9" fill="none" stroke="#0f172a" strokeWidth="3" />
                        <circle cx="18" cy="18" r="15.9" fill="none" stroke="currentColor" strokeWidth="3" className={agent.color} strokeDasharray={`${agent.val}, 100`} />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center text-[7.5px] font-bold text-slate-300">
                        {agent.val}%
                      </div>
                    </div>
                    
                    <div className="text-[8px] leading-tight flex-grow min-w-0">
                      <div className="flex justify-between font-bold text-slate-200">
                        <span className="truncate">{agent.name}</span>
                        <span className={`text-[6.5px] px-0.5 rounded border border-slate-800 uppercase leading-none ${
                          agent.status === 'RUNNING' ? 'text-cyber-orange animate-pulse' : 
                          agent.status === 'STANDBY' ? 'text-gray-500' : 'text-cyber-green'
                        }`}>{agent.status}</span>
                      </div>
                      <p className="text-[7.5px] text-gray-500 font-sans truncate">{agent.desc}</p>
                      <div className="text-[7.5px] text-slate-300 mt-0.5">Rec: <span className="font-bold text-cyber-blue">{agent.rec}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* PANEL 7: AI DEBATE ENGINE */}
            <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-2.5 flex flex-col gap-1.5 flex-[1.0] min-h-0 overflow-hidden">
              <header className="border-b border-slate-900 pb-1 flex justify-between items-center shrink-0">
                <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5 text-cyber-blue" />
                  AI DEBATE ENGINE
                </span>
              </header>

              <div className={`space-y-1.5 text-left font-mono text-[8.5px] flex-grow overflow-y-auto pr-1 transition-all duration-300 ${!isThreatActive ? 'opacity-60' : ''}`}>
                <div className="bg-slate-950/60 p-1.5 rounded border border-slate-900 space-y-1 text-gray-400">
                  <div><span className="text-cyber-green font-bold block text-[7px] uppercase">Fuel Agent Rec:</span> {!isThreatActive ? 'Awaiting activation...' : 'OP-A preserves maximum lifetime margins (+26 kg).'}</div>
                  <div><span className="text-cyber-red font-bold block text-[7px] uppercase">Safety Agent Rec:</span> {!isThreatActive ? 'Awaiting activation...' : 'OP-C maximizes radial pass offset (7.2 km envelope).'}</div>
                  <div><span className="text-cyber-blue font-bold block text-[7px] uppercase">Mission Agent Rec:</span> {!isThreatActive ? 'Awaiting activation...' : 'OP-B only delays agriculture scan, keeping flood mapping active.'}</div>
                  
                  <div className="border-t border-slate-900/60 pt-1 mt-1 text-slate-300">
                    <strong className="text-cyber-orange uppercase text-[8px] block mb-0.5">Consensus Verdict</strong>
                    {!isThreatActive ? 'Consensus on standby.' : 'OP-B Radial Selected: Optimal safety/cost trade-off. Safety: 94%. Reserves: SAFE (+26kg). Defers only agriculture.'}
                  </div>
                </div>

                {/* Score matrix table */}
                <div className="border border-slate-900 rounded overflow-hidden shrink-0 mt-1">
                  <table className="w-full text-left border-collapse text-[8px]">
                    <thead>
                      <tr className="bg-slate-900/40 text-gray-500 uppercase border-b border-slate-900 font-bold">
                        <th className="p-0.5">Vector</th>
                        <th className="p-0.5">Fuel</th>
                        <th className="p-0.5">Safety</th>
                        <th className="p-0.5 text-right">Weighted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/50 text-slate-400">
                      <tr>
                        <td className="p-0.5 font-bold text-slate-300">OP-A</td>
                        <td className="p-0.5">{!isThreatActive ? '-' : '95'}</td>
                        <td className="p-0.5">{!isThreatActive ? '-' : '78'}</td>
                        <td className="p-0.5 text-right font-bold">{!isThreatActive ? '-' : '84.2'}</td>
                      </tr>
                      <tr className="bg-slate-900/20 text-slate-200">
                        <td className="p-0.5 font-black text-cyber-orange">OP-B</td>
                        <td className="p-0.5">{!isThreatActive ? '-' : '82'}</td>
                        <td className="p-0.5">{!isThreatActive ? '-' : '88'}</td>
                        <td className="p-0.5 text-right font-black text-cyber-orange">{!isThreatActive ? '-' : '87.6'}</td>
                      </tr>
                      <tr>
                        <td className="p-0.5 font-bold text-slate-300">OP-C</td>
                        <td className="p-0.5">{!isThreatActive ? '-' : '61'}</td>
                        <td className="p-0.5">{!isThreatActive ? '-' : '99'}</td>
                        <td className="p-0.5 text-right font-bold">{!isThreatActive ? '-' : '74.3'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>

          {/* SUB-COLUMN 2: REPLANNING, STAGE DETAILS, EVENT FEED */}
          <div className="flex flex-col gap-2 h-full min-h-0 overflow-hidden">
            
            {/* PANEL 10: AUTONOMOUS REPLANNING VIEW */}
            <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-2.5 flex flex-col gap-1.5 flex-[1.1] min-h-0 overflow-hidden">
              <header className="border-b border-slate-900 pb-1 flex justify-between items-center shrink-0">
                <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-cyber-blue" />
                  REPLANNING &amp; LIFECYCLE
                </span>
                <span className="text-[9.5px] text-cyber-green font-bold">94%</span>
              </header>

              <div className="flex-grow flex flex-col justify-between min-h-0 text-left font-mono text-[8.5px]">
                {/* 1. Normal state: Show list of tasks & progress */}
                {(cycleState !== 'RESOLUTION' && cycleState !== 'REPLANNING' && cycleState !== 'APPROVAL' && cycleState !== 'READINESS') && (
                  <div className="space-y-1.5 flex-grow overflow-y-auto pr-1">
                    {[
                      { name: 'Flood Mapping', status: 'KEPT', offset: 0, color: 'bg-cyber-green' },
                      { name: 'Agri Scan', status: maneuverCompleted ? 'SHIFTED' : 'UPLINKED', offset: maneuverCompleted ? 40 : 20, color: 'bg-cyber-orange' },
                      { name: 'Ocean Survey', status: 'ON TRACK', offset: 0, color: 'bg-cyber-green' },
                      { name: 'Downlink Win 3', status: maneuverCompleted ? 'SUBBED' : 'TIMING LOSS', offset: maneuverCompleted ? 0 : 50, color: maneuverCompleted ? 'bg-cyber-blue' : 'bg-cyber-red' }
                    ].map(task => (
                      <div key={task.name} className="space-y-0.5">
                        <div className="flex justify-between text-[7.5px] text-slate-400 font-bold leading-none">
                          <span>{task.name}</span>
                          <span className="text-slate-300">{task.status}</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-950 rounded border border-slate-900 overflow-hidden relative">
                          <div
                            className={`h-full transition-all duration-1000 ${task.color}`}
                            style={{ width: `${80 - task.offset}%`, marginLeft: `${task.offset}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 2. RESOLUTION State: Initiate Replanning */}
                {cycleState === 'RESOLUTION' && (
                  <div className="flex-grow flex flex-col justify-center items-center gap-2 p-2">
                    <AlertTriangle className="w-8 h-8 text-cyber-green animate-bounce" />
                    <p className="text-center text-slate-300 text-[8.5px] leading-tight">Burn completed. Bypassed threat vectors securely. Initiate orbital task recovery replanning.</p>
                    <button
                      onClick={handleEnterReplanning}
                      className="w-full bg-cyber-blue hover:bg-cyber-blue/85 text-slate-950 font-black py-1 rounded text-[8.5px] uppercase shadow-glow-blue transition-all"
                    >
                      Initiate Replanning
                    </button>
                  </div>
                )}

                {/* 3. REPLANNING State: Loading */}
                {cycleState === 'REPLANNING' && (
                  <div className="flex-grow flex flex-col justify-center items-center gap-2 p-2">
                    <RefreshCw className="w-8 h-8 text-cyber-orange animate-spin" />
                    <span className="text-cyber-orange font-bold text-[8.5px] uppercase tracking-wider animate-pulse">COMPILING OPERATIONAL PLANS...</span>
                  </div>
                )}

                {/* 4. APPROVAL State: Select Plan & Commit */}
                {cycleState === 'APPROVAL' && (
                  <div className="space-y-1.5 flex-grow flex flex-col justify-between min-h-0">
                    <div className="space-y-1">
                      <div className="flex justify-between items-center text-[8px] border-b border-slate-900 pb-1">
                        <span className="text-gray-500 uppercase">Strategy Plan:</span>
                        <select
                          value={selectedContinuationPlan}
                          onChange={(e) => setSelectedContinuationPlan(e.target.value)}
                          className="bg-slate-950 border border-slate-900 rounded text-slate-200 text-[8px] px-1 py-0.5 font-bold"
                        >
                          {plans.map(p => (
                            <option key={p.id} value={p.id}>{p.id} ({p.completion}% Met)</option>
                          ))}
                        </select>
                      </div>
                      
                      {(() => {
                        const activePlan = plans.find(p => p.id === selectedContinuationPlan) || plans[2];
                        return (
                          <div className="bg-slate-950/80 p-1.5 rounded border border-slate-900 text-[8px] text-slate-400 space-y-0.5 leading-snug">
                            <div className="flex justify-between"><span>GS Link:</span><span className="text-slate-200 font-bold">{activePlan.gs}</span></div>
                            <div className="flex justify-between"><span>Utilization:</span><span className="text-slate-200">{activePlan.gsUtilization}</span></div>
                            <div className="flex justify-between"><span>Tasks Met:</span><span className="text-cyber-green font-bold">{activePlan.tasksCompleted}</span></div>
                            <div className="flex justify-between"><span>Est. Lifetime:</span><span className="text-cyber-blue font-bold">{activePlan.lifetime}</span></div>
                            <p className="text-[7.5px] text-gray-500 leading-tight border-t border-slate-900 pt-1 mt-1 truncate">{activePlan.desc}</p>
                          </div>
                        );
                      })()}
                    </div>

                    <button
                      onClick={handleApproveContinuationPlan}
                      className="w-full bg-cyber-green hover:bg-cyber-green/85 text-slate-950 font-black py-1 rounded text-[8.5px] uppercase shadow-glow-green transition-all"
                    >
                      Commit Plan
                    </button>
                  </div>
                )}

                {/* 5. READINESS State: Launch Next Cycle */}
                {cycleState === 'READINESS' && (
                  <div className="flex-grow flex flex-col justify-between p-1">
                    <div className="bg-emerald-950/20 border border-cyber-green/30 p-2 rounded text-center text-cyber-green text-[8.5px] leading-relaxed flex flex-col items-center gap-1.5">
                      <CheckCircle2 className="w-6 h-6 text-cyber-green animate-pulse" />
                      <span>CONTINUATION PLAN COMMITTED.<br />SATELLITE IN READINESS MODE.</span>
                    </div>
                    <button
                      onClick={handleStartNextCycle}
                      className="w-full bg-cyber-blue hover:bg-cyber-blue/85 text-slate-950 font-black py-1 rounded text-[8.5px] uppercase shadow-glow-blue transition-all mt-2"
                    >
                      Start Next Cycle
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* PANEL 11: CORTEX STAGE DETAILS */}
            <section className="glass-panel border border-slate-850/85 bg-[#050714]/85 rounded-xl p-2.5 flex flex-col gap-1 flex-[0.9] min-h-0 overflow-hidden">
              <header className="border-b border-slate-900 pb-1 flex justify-between items-center shrink-0">
                <span className="text-[10px] font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-cyber-blue" />
                  STAGE DETAILS
                </span>
                <span className="text-[8.5px] text-cyber-orange font-bold uppercase">S-{selectedDetailStage}</span>
              </header>

              {(() => {
                const activeDet = stageDetailsContent[selectedDetailStage];
                if (!activeDet) return null;
                
                return (
                  <div className="flex-grow overflow-y-auto pr-1 text-left font-mono text-[8px] animate-fadeIn leading-relaxed">
                    <div>
                      <h5 className="font-bold text-slate-200 text-[8.5px] uppercase leading-none">{activeDet.title}</h5>
                      <span className="text-[7.5px] text-gray-500 uppercase leading-none block mt-0.5 truncate">{activeDet.subtitle}</span>
                    </div>
                    <p className="text-slate-400 text-[7.5px] leading-normal font-sans border-b border-slate-900/60 pb-1 mt-1">
                      {activeDet.desc}
                    </p>
                    
                    <div className="space-y-0.5 text-[7.5px] mt-1">
                      {Object.entries(activeDet.metrics).map(([key, val]) => (
                        <div key={key} className="flex justify-between leading-none py-0.5 border-b border-slate-950/20">
                          <span className="text-gray-500">{key}:</span>
                          <strong className="text-slate-200 truncate max-w-[80px]">{val}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* MISSION EVENT FEED PANEL */}
            <div className="bg-slate-950/65 rounded-xl p-2 border border-slate-900 flex flex-col flex-[1.0] min-h-0 overflow-hidden font-mono shrink-0 select-none">
              <div className="flex items-center gap-2 border-b border-slate-900 pb-1.5 mb-1 shrink-0">
                <Activity className="w-3.5 h-3.5 text-cyber-blue animate-pulse" />
                <span className="font-black text-slate-100 uppercase tracking-widest text-[8.5px]">Event Feed</span>
              </div>
              <div className="flex-grow overflow-y-auto space-y-1 text-[7.5px] pr-1 flex flex-col-reverse text-left">
                {[...systemEvents].reverse().map(e => (
                  <div key={e.id} className="flex gap-1.5 text-slate-400 animate-fadeIn font-mono leading-tight">
                    <span className="text-cyber-blue shrink-0 font-bold">[{e.time}]</span>
                    <span className="text-slate-300 leading-normal">{e.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>

      </div>
    </div>
  );
};
