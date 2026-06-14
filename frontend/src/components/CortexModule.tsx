import React, { useState, useEffect, useRef } from 'react';
import {
  Brain,
  AlertOctagon,
  Sliders,
  Info,
  Activity,
  Eye,
  Radio,
  Clock,
  CheckCircle2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

interface Satellite {
  id: string;
  name: string;
  norad_id: string;
  tle_line1: string;
  tle_line2: string;
  fuel_budget: number;
  current_position?: { x: number; y: number; z: number; alt: number };
  risk_status: string;
}

interface Conjunction {
  id: string;
  satellite_a: string;
  satellite_b: string;
  closest_approach_time: string;
  timeOffsetSeconds: number;
  distance_km: number;
  probability: number;
  urgency: string;
  status: string;
  coordinate?: { x: number; y: number; z: number };
}

interface Debate {
  id: string;
  conjunction_id: string;
  agent_a_response: string;
  agent_b_response: string;
  agent_c_response: string;
  judge_verdict: string;
  confidence_score: number;
}

interface CortexModuleProps {
  conjunctions: Conjunction[];
  satellites: Satellite[];
  activeDebate: Debate | null;
  isDebating: boolean;
  whatIfResult: any | null;
  isSimulating: boolean;
  onTriggerConjunction: () => Promise<void>;
  onRunDebate: (id: string) => Promise<void>;
  onExecuteCAM: (satId: string, conjId: string) => Promise<void>;
  onRunWhatIf: (scenario: string) => Promise<void>;
  onSendCommand: (cmdText: string) => Promise<any>;
  demoStep: number;
  onNavigate: (page: 'home' | 'planning' | 'scheduling' | 'cortex' | 'livefeed' | 'dashboard' | 'login' | 'signup' | 'globalintel' | 'threatcenter' | 'healing') => void;
  // Shared Cortex simulation states
  sharedCortexStatus?: 'STANDBY' | 'ACTIVE' | 'EXECUTING' | 'REPLANNING';
  setSharedCortexStatus?: React.Dispatch<React.SetStateAction<'STANDBY' | 'ACTIVE' | 'EXECUTING' | 'REPLANNING'>>;
  sharedActiveConj?: any;
  setSharedActiveConj?: React.Dispatch<React.SetStateAction<any>>;
  sharedFuelRemaining?: number;
  setSharedFuelRemaining?: React.Dispatch<React.SetStateAction<number>>;
  sharedSelectedOptionId?: string;
  setSharedSelectedOptionId?: React.Dispatch<React.SetStateAction<string>>;
  sharedManeuverCompleted?: boolean;
  setSharedManeuverCompleted?: React.Dispatch<React.SetStateAction<boolean>>;
  sharedStageStates?: Record<number, 'locked' | 'active' | 'completed' | 'blocked'>;
  setSharedStageStates?: React.Dispatch<React.SetStateAction<Record<number, 'locked' | 'active' | 'completed' | 'blocked'>>>;
  sharedExpandedPanels?: Record<number, boolean>;
  setSharedExpandedPanels?: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
  sharedActiveDetailStage?: number;
  setSharedActiveDetailStage?: React.Dispatch<React.SetStateAction<number>>;
  autoStartSimulation?: boolean;
  onSimulationStarted?: () => void;
}

interface ToastMessage {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export const CortexModule: React.FC<CortexModuleProps> = (props) => {
  const {
    conjunctions: initialConjunctions,
    satellites: initialSatellites,
    activeDebate: initialActiveDebate,
    isDebating: initialIsDebating,
    whatIfResult: initialWhatIfResult,
    isSimulating: initialIsSimulating,
    onTriggerConjunction,
    onRunDebate,
    onExecuteCAM,
    onRunWhatIf,
    onSendCommand,
    demoStep,
    onNavigate,
    autoStartSimulation,
    onSimulationStarted
  } = props;

  // Page UI State
  const [localCortexStatus, setLocalCortexStatus] = useState<'STANDBY' | 'ACTIVE' | 'EXECUTING' | 'REPLANNING'>('STANDBY');
  const cortexStatus = props.sharedCortexStatus !== undefined ? props.sharedCortexStatus : localCortexStatus;
  const setCortexStatus = props.setSharedCortexStatus !== undefined ? props.setSharedCortexStatus : setLocalCortexStatus;
  const [activeSatellite, setActiveSatellite] = useState<string>('Sentinel-2A');
  const [localFuelRemaining, setLocalFuelRemaining] = useState<number>(44);
  const fuelRemaining = props.sharedFuelRemaining !== undefined ? props.sharedFuelRemaining : localFuelRemaining;
  const setFuelRemaining = props.setSharedFuelRemaining !== undefined ? props.setSharedFuelRemaining : setLocalFuelRemaining;
  const [deorbitReserve, setDeorbitReserve] = useState<'SAFE' | 'WARNING' | 'CRITICAL'>('SAFE');
  const [loopCycle, setLoopCycle] = useState<string>('Cycle #3');

  // Clocks
  const [utcTime, setUtcTime] = useState('');
  const [istTime, setIstTime] = useState('');

  // Clocks Effect
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setUtcTime(now.toUTCString().slice(17, 25) + ' UTC');
      const ist = new Date(now.getTime() + (5.5 * 60 * 60 * 1000));
      setIstTime(ist.toUTCString().slice(17, 25) + ' IST');
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // Stage Panel Collapsible drawer
  const [localActiveDetailStage, setLocalActiveDetailStage] = useState<number>(1);
  const activeDetailStage = props.sharedActiveDetailStage !== undefined ? props.sharedActiveDetailStage : localActiveDetailStage;
  const setActiveDetailStage = props.setSharedActiveDetailStage !== undefined ? props.setSharedActiveDetailStage : setLocalActiveDetailStage;

  // Reference props to prevent unused variable errors
  useEffect(() => {
    const _props = {
      initialConjunctions,
      initialSatellites,
      initialActiveDebate,
      initialIsDebating,
      initialWhatIfResult,
      initialIsSimulating,
      onTriggerConjunction,
      onRunDebate,
      onExecuteCAM,
      onRunWhatIf,
      onSendCommand,
      demoStep
    };
    console.log('Props log:', _props);
  }, [
    initialConjunctions,
    initialSatellites,
    initialActiveDebate,
    initialIsDebating,
    initialWhatIfResult,
    initialIsSimulating,
    onTriggerConjunction,
    onRunDebate,
    onExecuteCAM,
    onRunWhatIf,
    onSendCommand,
    demoStep
  ]);

  // Conjunction and Pipeline states
  const [localActiveConj, setLocalActiveConj] = useState<any>(null);
  const activeConj = props.sharedActiveConj !== undefined ? props.sharedActiveConj : localActiveConj;
  const setActiveConj = props.setSharedActiveConj !== undefined ? props.setSharedActiveConj : setLocalActiveConj;
  const currentSatName = activeConj?.satellite_name || activeSatellite;

  const [maneuverOptions, setManeuverOptions] = useState<any[]>([]);
  const [localSelectedOptionId, setLocalSelectedOptionId] = useState<string>('OP-B');
  const selectedOptionId = props.sharedSelectedOptionId !== undefined ? props.sharedSelectedOptionId : localSelectedOptionId;
  const setSelectedOptionId = props.setSharedSelectedOptionId !== undefined ? props.setSharedSelectedOptionId : setLocalSelectedOptionId;
  const [recommendedOptionId, setRecommendedOptionId] = useState<string>('OP-B');
  const [debateData, setDebateData] = useState<any>(null);
  const [whatIfScenario, setWhatIfScenario] = useState<string>('Radial');
  const [whatIfData, setWhatIfData] = useState<any>(null);
  const [groundStationData, setGroundStationData] = useState<any>(null);
  const [replanningData, setReplanningData] = useState<any>(null);
  const [learningLoopData, setLearningLoopData] = useState<any>(null);
  const [finalReportData, setFinalReportData] = useState<any>(null);

  // Panels collapsible state
  const [localExpandedPanels, setLocalExpandedPanels] = useState<Record<number, boolean>>({});
  const expandedPanels = props.sharedExpandedPanels !== undefined ? props.sharedExpandedPanels : localExpandedPanels;
  const setExpandedPanels = props.setSharedExpandedPanels !== undefined ? props.setSharedExpandedPanels : setLocalExpandedPanels;

  // Stages states: 'locked' | 'active' | 'completed' | 'blocked'
  const [localStageStates, setLocalStageStates] = useState<Record<number, 'locked' | 'active' | 'completed' | 'blocked'>>({
    1: 'locked',
    2: 'locked',
    3: 'locked',
    4: 'locked',
    5: 'locked',
    6: 'locked',
    7: 'locked',
    8: 'locked',
    9: 'locked',
    10: 'locked',
    11: 'locked',
    12: 'locked',
    13: 'locked',
    14: 'locked',
    15: 'locked'
  });
  const stageStates = props.sharedStageStates !== undefined ? props.sharedStageStates : localStageStates;
  const setStageStates = props.setSharedStageStates !== undefined ? props.setSharedStageStates : setLocalStageStates;

  // Loading indicator states per stage
  const [stageLoading, setStageLoading] = useState<Record<number, boolean>>({});

  // Manual Override form states
  const [showOverridePanel, setShowOverridePanel] = useState<boolean>(false);
  const [overrideReason, setOverrideReason] = useState<string>('Preserve fuel');
  const [overrideText, setOverrideText] = useState<string>('');
  const [overrideTargetHighlighted, setOverrideTargetHighlighted] = useState<boolean>(false);

  // Toast notifications state
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Simulation execution steps tracking
  const [executionSteps, setExecutionSteps] = useState<{ label: string; done: boolean }[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(-1);

  // Mission events feed state
  const [systemEvents, setSystemEvents] = useState<{ time: string; text: string; id: string }[]>([]);
  const [aboutOpen, setAboutOpen] = useState<boolean>(false);

  const addSystemEvent = (text: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    const id = Math.random().toString(36).substring(2, 9);
    setSystemEvents(prev => {
      const copy = [...prev, { time, text, id }];
      if (copy.length > 50) copy.shift();
      return copy;
    });
  };

  // Push toast helper
  const addToast = (message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    addSystemEvent(message);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  // Sync active status on mount or when backend state changes
  const checkSystemStatus = async () => {
    try {
      const res = await fetch('/api/cortex/status');
      const statusData = await res.json();
      setCortexStatus(statusData.status);
      setActiveSatellite(statusData.activeSatellite);
      setFuelRemaining(statusData.fuelRemaining);
      setDeorbitReserve(statusData.deorbitReserve);
      setLoopCycle(statusData.loopCycle);

      if (statusData.activeConjunctionId) {
        const conjRes = await fetch('/api/cortex/conjunction/active');
        const conj = await conjRes.json();
        if (conj) {
          setActiveConj(conj);
          if (cortexStatus === 'STANDBY') {
            const newStates = { ...stageStates };
            for (let i = 1; i <= 15; i++) {
              newStates[i] = 'locked';
            }
            setStageStates(newStates);
            fetchOptions(conj._id);
            fetchDebate(conj._id);
            fetchLearningHistory();
          }
        }
      } else {
        setActiveConj(null);
        setManeuverOptions([]);
        setDebateData(null);
        setWhatIfData(null);
        setGroundStationData(null);
        setReplanningData(null);
        setFinalReportData(null);
        setStageStates({
          1: 'active',
          2: 'locked',
          3: 'locked',
          4: 'locked',
          5: 'locked',
          6: 'locked',
          7: 'locked',
          8: 'locked',
          9: 'locked',
          10: 'locked',
          11: 'locked',
          12: 'locked',
          13: 'locked',
          14: 'locked',
          15: 'locked'
        });
        setExpandedPanels({});
      }
    } catch (err) {
      console.error('Error fetching system status:', err);
    }
  };

  useEffect(() => {
    checkSystemStatus();
  }, []);

  const fetchOptions = async (conjId: string) => {
    try {
      const res = await fetch(`/api/cortex/maneuver-options/${conjId}`);
      const list = await res.json();
      setManeuverOptions(list);
      const rec = list.find((o: any) => o.recommended);
      if (rec) {
        setRecommendedOptionId(rec._id || rec.id);
        setSelectedOptionId(rec._id || rec.id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchDebate = async (conjId: string) => {
    try {
      const res = await fetch(`/api/cortex/debate/${conjId}`);
      const data = await res.json();
      setDebateData(data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchLearningHistory = async () => {
    try {
      const res = await fetch('/api/cortex/learning/history');
      const data = await res.json();
      setLearningLoopData(data);
    } catch (err) {
      console.error(err);
    }
  };

  const togglePanel = (stageNum: number) => {
    if (stageStates[stageNum] === 'locked') return;
    setExpandedPanels(prev => ({
      ...prev,
      [stageNum]: !prev[stageNum]
    }));
  };

  const handleSimulateThreat = async () => {
    try {
      setCortexStatus('ACTIVE');
      setStageLoading({ 1: true });
      addToast('Simulating LEO environment scanning...', 'info');

      let conj = activeConj;
      if (!conj) {
        const res = await fetch('/api/cortex/conjunction/simulate', { method: 'POST' });
        conj = await res.json();
        setActiveConj(conj);
      }

      setStageLoading({ 1: false });
      setStageStates(prev => ({ ...prev, 1: 'completed', 2: 'active' }));
      setExpandedPanels({ 1: true, 2: true });
      addToast(`Stage 1: Threat Vector Traced between ${conj.satellite_name || 'Sentinel-2A'} and ${conj.threat_object_name || 'Debris 48291'}`, 'warning');

      // Stage 2 Auto-run (0.8s)
      setTimeout(async () => {
        setStageStates(prev => ({ ...prev, 2: 'completed', 3: 'active' }));
        setExpandedPanels(prev => ({ ...prev, 2: false, 3: true }));
        addToast('Stage 2: Data Confidence verified (91% GREEN)', 'success');

        // Stage 3 Auto-run (1.2s)
        setTimeout(() => {
          setStageStates(prev => ({ ...prev, 3: 'completed', 4: 'active' }));
          setExpandedPanels(prev => ({ ...prev, 3: false, 4: true }));
          addToast(`Stage 3: Threat level classified as ${conj.threat_level || 'HIGH'} (Score: 72/100)`, 'warning');

          // Stage 4 Auto-run (0.8s)
          setTimeout(() => {
            setStageStates(prev => ({ ...prev, 4: 'completed', 5: 'active' }));
            setExpandedPanels(prev => ({ ...prev, 4: false, 5: true }));
            addToast('Stage 4: Mission Impact Assessment complete. Mission Success: 94%', 'info');

            // Stage 5 Auto-run (1.2s)
            setTimeout(() => {
              setStageStates(prev => ({ ...prev, 5: 'completed', 6: 'active' }));
              setExpandedPanels(prev => ({ ...prev, 5: false, 6: true }));
              addToast('Stage 5: Deorbit Reserve floor verified (+26 kg margin)', 'success');

              // Stage 6 Auto-run (1.2s)
              setTimeout(() => {
                setStageStates(prev => ({ ...prev, 6: 'completed', 7: 'active' }));
                setExpandedPanels(prev => ({ ...prev, 6: false, 7: true }));
                addToast('Stage 6: Multi-satellite coordination complete. ImagingSat-07 recommended', 'info');

                // Stage 7 Auto-run (0.8s)
                setTimeout(async () => {
                  await fetchOptions(conj.id || conj._id);
                  setStageStates(prev => ({ ...prev, 7: 'completed', 8: 'active' }));
                  setExpandedPanels(prev => ({ ...prev, 7: false, 8: true }));
                  addToast('Stage 7: 7 maneuver options generated', 'success');

                  // Stage 8 Auto-run (1.2s)
                  setTimeout(async () => {
                    await fetchDebate(conj.id || conj._id);
                    setStageStates(prev => ({ ...prev, 8: 'completed', 9: 'active' }));
                    setExpandedPanels(prev => ({ ...prev, 8: false, 9: true }));
                    addToast('Stage 8: AI Debate Committee finished deliberation', 'info');

                    // Stage 9 Auto-run (1.2s)
                    setTimeout(() => {
                      setStageStates(prev => ({ ...prev, 9: 'completed' }));
                      setExpandedPanels(prev => ({ ...prev, 8: false, 9: true }));
                      addToast('Stage 9: Final recommendation loaded. Awaiting flight controller approval', 'warning');
                    }, 1200);
                  }, 1200);
                }, 800);
              }, 1200);
            }, 1200);
          }, 800);
        }, 1200);
      }, 800);
    } catch (err) {
      console.error(err);
      addToast('Failed to trigger simulation.', 'error');
    }
  };

  // Auto-start simulation if triggered from Debris Intel redirection
  useEffect(() => {
    if (autoStartSimulation && activeConj && cortexStatus === 'STANDBY') {
      if (onSimulationStarted) onSimulationStarted();
      handleSimulateThreat();
    }
  }, [autoStartSimulation, activeConj, cortexStatus]);

  const handleRequestTracking = () => {
    addToast('Requesting urgent tracking update pass from CelesTrak...', 'info');
    setTimeout(() => {
      addToast('Updated TLE loaded. Freshness index updated: 0.2 hours old.', 'success');
    }, 2000);
  };

  const handleRunWhatIfScenario = async (scenario: string) => {
    if (!activeConj) return;
    try {
      setStageLoading({ 10: true });
      setStageStates(prev => ({ ...prev, 10: 'active' }));
      setExpandedPanels(prev => ({ ...prev, 10: true }));
      addToast(`Simulating 72-hour propagation for: ${scenario}...`, 'info');

      const res = await fetch(`/api/cortex/whatif/${activeConj.id || activeConj._id}/${scenario}`);
      const data = await res.json();
      setWhatIfData(data);
      setStageLoading({ 10: false });
      setStageStates(prev => ({ ...prev, 10: 'completed' }));
      addToast(`Stage 10: Propagation complete for ${scenario}`, 'success');
    } catch (err) {
      console.error(err);
    }
  };

  const handleTriggerOverrideFlow = () => {
    setShowOverridePanel(true);
    setOverrideTargetHighlighted(true);
    setStageStates(prev => ({ ...prev, 7: 'completed' }));
    setExpandedPanels(prev => ({ ...prev, 7: true, 9: false }));
    addToast('Override requested. Select alternative burn vector in Stage 7.', 'warning');
  };

  const handleConfirmDecision = async (optionId: string, isOverride: boolean = false) => {
    if (!activeConj) return;
    try {
      setCortexStatus('EXECUTING');
      addToast(isOverride ? 'Submitting manual override decision...' : 'Submitting burn approval...', 'info');

      const body = {
        conjunction_id: activeConj.id || activeConj._id,
        recommended_maneuver_option_id: recommendedOptionId,
        selected_maneuver_option_id: optionId,
        decision_type: isOverride ? 'override' : 'approve',
        approved: !isOverride,
        manual_override: isOverride,
        override_reason: isOverride ? overrideReason : '',
        override_reason_text: isOverride ? overrideText : '',
        operator_name: 'ESA Flight Controller'
      };

      const res = await fetch('/api/cortex/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();

      if (data.success) {
        addToast(isOverride ? 'Override decision recorded in audit logs' : 'Burn approved by Flight Director', 'success');
        setShowOverridePanel(false);
        setOverrideTargetHighlighted(false);

        // Auto-progress to Stage 9 (Burn Planning)
        setStageStates(prev => ({ ...prev, 8: 'completed', 9: 'active' }));
        setExpandedPanels(prev => ({ ...prev, 8: false, 9: true }));
        setStageLoading({ 9: true });

        setTimeout(() => {
          setStageLoading({ 9: false });
          setStageStates(prev => ({ ...prev, 9: 'completed', 10: 'active' }));
          setExpandedPanels(prev => ({ ...prev, 9: false, 10: true }));
          addToast('Stage 9: Burn command package generated & signed', 'success');

          // Stage 10 Ground Station Coordination (1.2s)
          setStageLoading({ 10: true });
          fetch(`/api/cortex/ground-station-check/${activeConj.id || activeConj._id}/${optionId}`)
            .then(res => res.json())
            .then(gsData => {
              setGroundStationData(gsData);
              setTimeout(() => {
                setStageLoading({ 10: false });
                setStageStates(prev => ({ ...prev, 10: 'completed', 11: 'active' }));
                setExpandedPanels(prev => ({ ...prev, 10: false, 11: true }));
                addToast('Stage 10: Ground Station contention resolved', 'success');

                // Stage 11 Pre-Maneuver Verification (1.0s)
                setStageLoading({ 11: true });
                setTimeout(() => {
                  setStageLoading({ 11: false });
                  setStageStates(prev => ({ ...prev, 11: 'completed', 12: 'active' }));
                  setExpandedPanels(prev => ({ ...prev, 11: false, 12: true }));
                  addToast('Stage 11: Pre-maneuver telemetry lock PASSED', 'success');

                  // Stage 12 Maneuver Execution Animate
                  const steps = [
                    'Burn command transmitted via Hyderabad uplink',
                    'Thruster firing confirmed by telemetry feeds',
                    'Delta-V applied: 0.08 m/s',
                    'Orbit parameters updated in LEO database',
                    'Fuel deducted: 4.0 kg',
                    'Threat probability recomputed: 1 in 2,100,000',
                    'New TLE generated and broadcast to space networks'
                  ];

                  setExecutionSteps(steps.map(s => ({ label: s, done: false })));
                  setCurrentStepIndex(0);

                  let stepIdx = 0;
                  const stepInterval = setInterval(() => {
                    if (stepIdx < steps.length) {
                      setExecutionSteps(prev => prev.map((s, idx) => idx === stepIdx ? { ...s, done: true } : s));
                      setCurrentStepIndex(stepIdx);
                      stepIdx++;
                    } else {
                      clearInterval(stepInterval);
                      setStageStates(prev => ({ ...prev, 12: 'completed', 13: 'active' }));
                      setExpandedPanels(prev => ({ ...prev, 12: false, 13: true }));
                      addToast('Stage 12: Burn successfully executed. Threat RESOLVED', 'success');

                      // Stage 13 Post-Maneuver Verification (1.0s)
                      setStageLoading({ 13: true });
                      setTimeout(() => {
                        setStageLoading({ 13: false });
                        setStageStates(prev => ({ ...prev, 13: 'completed', 14: 'active' }));
                        setExpandedPanels(prev => ({ ...prev, 13: false, 14: true }));
                        addToast('Stage 13: Post-maneuver trajectory offset verified (+3.4 km)', 'success');

                        // Stage 14 Autonomous Mission Replanning (1.2s)
                        setStageLoading({ 14: true });
                        fetch(`/api/cortex/replan/${activeConj.id || activeConj._id}`)
                          .then(res => res.json())
                          .then(replanData => {
                            setReplanningData(replanData);
                            setTimeout(() => {
                              setStageLoading({ 14: false });
                              setStageStates(prev => ({ ...prev, 14: 'completed', 15: 'active' }));
                              setExpandedPanels(prev => ({ ...prev, 14: false, 15: true }));
                              addToast('Stage 14: Task schedule re-ranked & fuel constraints updated', 'success');

                              // Stage 15 Learning & Mission Recovery (1.0s)
                              setStageLoading({ 15: true });
                              fetch(`/api/cortex/report/${activeConj.id || activeConj._id}`)
                                .then(res => res.json())
                                .then(reportData => {
                                  setFinalReportData(reportData);
                                  fetchLearningHistory();
                                  setTimeout(() => {
                                    setStageLoading({ 15: false });
                                    setStageStates(prev => ({ ...prev, 15: 'completed' }));
                                    setCortexStatus('STANDBY');
                                    addToast('Stage 15: Final Report generated & learning weights recalibrated', 'success');
                                  }, 1000);
                                });
                            }, 1200);
                          });
                      }, 1000);
                    }
                  }, 600);
                }, 1000);
              }, 1200);
            });
        }, 1000);
      }
    } catch (err) {
      console.error(err);
      addToast('Error recording operator decision.', 'error');
    }
  };

  const handleExportReport = () => {
    addToast('Preparing report compilation...', 'info');
    setTimeout(() => {
      const element = document.createElement("a");
      const file = new Blob([JSON.stringify(finalReportData, null, 2)], { type: 'text/plain' });
      element.href = URL.createObjectURL(file);
      element.download = "cortex-mission-report-cycle3.json";
      document.body.appendChild(element);
      element.click();
      document.body.removeChild(element);
      addToast('Report exported successfully', 'success');
    }, 1500);
  };

  const handleStartNewCycle = async () => {
    try {
      addToast('Resetting CORTEX status variables...', 'info');
      await fetch('/api/demo/reset', { method: 'POST' });
      setLoopCycle('Cycle #4');
      setStageStates({
        1: 'locked',
        2: 'locked',
        3: 'locked',
        4: 'locked',
        5: 'locked',
        6: 'locked',
        7: 'locked',
        8: 'locked',
        9: 'locked',
        10: 'locked',
        11: 'locked',
        12: 'locked',
        13: 'locked',
        14: 'locked',
        15: 'locked'
      });
      setActiveConj(null);
      setManeuverOptions([]);
      setDebateData(null);
      setWhatIfData(null);
      setGroundStationData(null);
      setReplanningData(null);
      setFinalReportData(null);
      setExpandedPanels({});
      addToast('Nominal LEO scanning cycle restored.', 'success');
    } catch (err) {
      console.error(err);
    }
  };

  const getSafetyIndex = () => {
    if (activeConj && activeConj.status === 'active') return 68;
    return 98;
  };

  // Reference unused state variables and functions to prevent TS6133 strict mode compilation errors
  useEffect(() => {
    const _unused = {
      maneuverOptions,
      debateData,
      whatIfScenario,
      setWhatIfScenario,
      whatIfData,
      groundStationData,
      learningLoopData,
      expandedPanels,
      stageLoading,
      overrideTargetHighlighted,
      togglePanel,
      getSafetyIndex,
      replanningData,
      getStageTimelineClass,
      handleRunWhatIfScenario
    };
    console.log('Unused vars reference logs:', _unused);
  }, [
    maneuverOptions,
    debateData,
    whatIfScenario,
    whatIfData,
    groundStationData,
    learningLoopData,
    expandedPanels,
    stageLoading,
    overrideTargetHighlighted,
    replanningData,
    handleRunWhatIfScenario
  ]);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 3D ORBITAL VIEW DIGITAL TWIN - THREE.JS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<any>(null);

  const satMeshRef = useRef<THREE.Mesh | null>(null);
  const threatMeshRef = useRef<THREE.Mesh | null>(null);
  const beamLineRef = useRef<THREE.Line | null>(null);
  const thrusterPlumeRef = useRef<THREE.Points | null>(null);
  const safeOrbitLineRef = useRef<THREE.Line | null>(null);
  const threatConeRef = useRef<THREE.Mesh | null>(null);

  const isThreatMode = activeConj !== null && activeConj.status !== 'mitigated';
  const isExecuting = cortexStatus === 'EXECUTING';

  // Refs to avoid stale closures
  const isThreatModeRef = useRef(isThreatMode);
  const isExecutingRef = useRef(isExecuting);
  const selectedManeuverRef = useRef(selectedOptionId);
  const currentStepIndexRef = useRef(currentStepIndex);

  useEffect(() => { isThreatModeRef.current = isThreatMode; }, [isThreatMode]);
  useEffect(() => { isExecutingRef.current = isExecuting; }, [isExecuting]);
  useEffect(() => { selectedManeuverRef.current = selectedOptionId; }, [selectedOptionId]);
  useEffect(() => { currentStepIndexRef.current = currentStepIndex; }, [currentStepIndex]);

  useEffect(() => {
    if (!containerRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight || 350;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030712, 0.05);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(4, 3, 5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    containerRef.current.innerHTML = '';
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 15;
    controls.minDistance = 2.5;
    controlsRef.current = controls;

    // Lighting
    scene.add(new THREE.AmbientLight(0x0b1329, 2.5));
    const sunLight = new THREE.DirectionalLight(0x00f0ff, 1.5);
    sunLight.position.set(5, 5, 5);
    scene.add(sunLight);

    // Earth Hologram
    const earthGroup = new THREE.Group();
    scene.add(earthGroup);

    const earthCore = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0x050b18, transparent: true, opacity: 0.9 })
    );
    earthGroup.add(earthCore);

    const earthGrid = new THREE.Mesh(
      new THREE.SphereGeometry(1.51, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0x0084ff, wireframe: true, transparent: true, opacity: 0.18 })
    );
    earthGroup.add(earthGrid);

    const equatorGeo = new THREE.RingGeometry(1.52, 1.53, 64);
    const equatorMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide, transparent: true, opacity: 0.3 });
    const equator = new THREE.Mesh(equatorGeo, equatorMat);
    equator.rotation.x = Math.PI / 2;
    earthGroup.add(equator);

    const meridian = new THREE.Mesh(equatorGeo, equatorMat);
    meridian.rotation.y = Math.PI / 2;
    earthGroup.add(meridian);

    // Atmosphere
    const atmos = new THREE.Mesh(
      new THREE.SphereGeometry(1.58, 32, 32),
      new THREE.MeshBasicMaterial({
        color: 0x00a8ff,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide
      })
    );
    earthGroup.add(atmos);

    // Ground Station Coordinates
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

    createGSPoint(12.97, 77.59, 0xff0055); // Bengaluru (Conflict)
    const g_hyderabad = createGSPoint(17.38, 78.48, 0x00ff66); // Hyderabad (Active)
    createGSPoint(28.61, 77.20, 0xffdd00); // Delhi (Upcoming)

    // Primary Polar LEO Orbit (Sentinel-2A)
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
      safeOrbitPoints.push(new THREE.Vector3((rOrbit + 0.15) * Math.cos(angle), 0.1 * Math.sin(angle), (rOrbit + 0.15) * Math.sin(angle)));
    }
    const safeOrbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(safeOrbitPoints),
      new THREE.LineDashedMaterial({ color: 0x00ff66, dashSize: 0.1, gapSize: 0.05, transparent: true, opacity: 0.8 })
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
        rOrbit * Math.sin(angle) * Math.sin(Math.PI / 3),
        rOrbit * Math.sin(angle) * Math.cos(Math.PI / 3)
      ));
    }
    const debrisOrbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(debrisOrbitPoints),
      new THREE.LineBasicMaterial({ color: 0xff0055, transparent: true, opacity: 0.4 })
    );
    scene.add(debrisOrbitLine);

    // Conjunction warning corridor sphere
    const corridorMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xff0055, transparent: true, opacity: 0.15 })
    );
    corridorMesh.position.set(-rOrbit, 0, 0);
    scene.add(corridorMesh);

    // Threat cone / Probability envelope
    const threatConeGeo = new THREE.ConeGeometry(0.18, 0.45, 16, 1, true);
    const threatConeMat = new THREE.MeshBasicMaterial({
      color: 0xff0055,
      wireframe: true,
      transparent: true,
      opacity: 0.15
    });
    const threatCone = new THREE.Mesh(threatConeGeo, threatConeMat);
    threatCone.position.set(-rOrbit, 0, 0);
    threatCone.rotation.z = Math.PI / 2;
    scene.add(threatCone);
    threatConeRef.current = threatCone;

    // Satellite Mesh
    const satMesh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 16), new THREE.MeshBasicMaterial({ color: 0x00f0ff }));
    scene.add(satMesh);
    satMeshRef.current = satMesh;

    // Thruster Plume
    const plumeGeo = new THREE.BufferGeometry();
    const plumePoints = 15;
    const plumePositions = new Float32Array(plumePoints * 3);
    plumeGeo.setAttribute('position', new THREE.BufferAttribute(plumePositions, 3));
    const thrusterPlume = new THREE.Points(plumeGeo, new THREE.PointsMaterial({ color: 0xffa500, size: 0.05, transparent: true, opacity: 0.8 }));
    thrusterPlume.visible = false;
    scene.add(thrusterPlume);
    thrusterPlumeRef.current = thrusterPlume;

    // Debris Mesh
    const threatMesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 16), new THREE.MeshBasicMaterial({ color: 0xff0055 }));
    scene.add(threatMesh);
    threatMeshRef.current = threatMesh;

    // Ground station beam line
    const beamLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.5 })
    );
    scene.add(beamLine);
    beamLineRef.current = beamLine;

    // Stars
    const starsGeo = new THREE.BufferGeometry();
    const starsCount = 300;
    const starPositions = new Float32Array(starsCount * 3);
    for (let i = 0; i < starsCount * 3; i++) { starPositions[i] = (Math.random() - 0.5) * 40; }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    scene.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.04, transparent: true, opacity: 0.5 })));

    let animationFrameId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      const isThreat = isThreatModeRef.current;
      const isExec = isExecutingRef.current;
      const selectedM = selectedManeuverRef.current;
      const stepIdx = currentStepIndexRef.current;
      const isPostBurn = activeConj && activeConj.status === 'mitigated';

      threatMesh.visible = !isPostBurn;
      debrisOrbitLine.visible = !isPostBurn;
      threatCone.visible = !isPostBurn;

      // Cycle animation progress
      const cycleDuration = 30;
      const progress = isThreat ? Math.min(1.0, (elapsed % cycleDuration) / cycleDuration) : 0;

      let currentRadius = rOrbit;
      let targetRadius = rOrbit;

      if (isPostBurn || isExec) {
        if (selectedM === 'OP-B' || selectedM === 'OP-C' || selectedM === 'OP-G') { targetRadius = rOrbit + 0.15; }
        else if (selectedM === 'OP-A') { targetRadius = rOrbit + 0.08; }
      }

      if (isExec && stepIdx >= 4) {
        // Thrusters firing!
        currentRadius = THREE.MathUtils.lerp(rOrbit, targetRadius, (elapsed % 3) / 3);
        safeOrbitLine.visible = true;
      } else if (isPostBurn) {
        currentRadius = targetRadius;
        safeOrbitLine.visible = true;
      }

      // Satellite position
      const satAngle = progress * Math.PI;
      const sx = currentRadius * Math.cos(satAngle);
      const sy = 0.05 * Math.sin(satAngle);
      const sz = currentRadius * Math.sin(satAngle);
      satMesh.position.set(sx, sy, sz);

      // Thruster exhaust particles
      if (isExec && stepIdx === 4 && thrusterPlumeRef.current) {
        thrusterPlume.visible = true;
        const pos = thrusterPlume.geometry.attributes.position.array as Float32Array;
        const tx = -Math.sin(satAngle);
        const tz = Math.cos(satAngle);
        for (let i = 0; i < plumePoints; i++) {
          const spread = 0.05;
          const idx = i * 3;
          pos[idx] = sx - tx * 0.1 + (Math.random() - 0.5) * spread;
          pos[idx + 1] = sy + (Math.random() - 0.5) * spread;
          pos[idx + 2] = sz - tz * 0.1 + (Math.random() - 0.5) * spread;
        }
        thrusterPlume.geometry.attributes.position.needsUpdate = true;
      } else {
        thrusterPlume.visible = false;
      }

      // Debris position
      let threatAngle;
      if (isPostBurn) {
        threatAngle = progress * Math.PI + 0.5;
      } else {
        const angleOffset = 0.35 * (1.0 - progress);
        threatAngle = progress * Math.PI + Math.PI / 2 + (Math.PI / 2) * progress + angleOffset;
      }

      const tx = rOrbit * Math.cos(threatAngle);
      const ty = rOrbit * Math.sin(threatAngle) * Math.sin(Math.PI / 3);
      const tz = rOrbit * Math.sin(threatAngle) * Math.cos(Math.PI / 3);
      threatMesh.position.set(tx, ty, tz);

      // Distance calculation
      const distUnit = satMesh.position.distanceTo(threatMesh.position);
      const calculatedMeters = Math.round(distUnit * 2000);

      // Direct DOM update for main view HUD distance
      const hudDistanceMain = document.getElementById('hud-distance-main');
      if (hudDistanceMain) {
        if (isPostBurn) {
          let finalM = 3400;
          if (selectedM === 'OP-A') finalM = 2800;
          else if (selectedM === 'OP-C') finalM = 7200;
          hudDistanceMain.innerText = `${finalM} m`;
        } else if (isExec && stepIdx >= 4) {
          hudDistanceMain.innerText = `${Math.round(120 + 3280 * ((elapsed % 3) / 3))} m`;
        } else {
          hudDistanceMain.innerText = `${Math.max(92, calculatedMeters)} m`;
        }
      }

      // Direct DOM update for altitude and velocity in left panel
      const telemetryAlt = document.getElementById('telemetry-altitude');
      const telemetryVel = document.getElementById('telemetry-velocity');
      if (telemetryAlt) {
        const altV = (786.2 + Math.sin(elapsed * 0.2) * 1.8).toFixed(1);
        telemetryAlt.innerText = `${altV} km`;
      }
      if (telemetryVel) {
        const velV = (7.53 + Math.cos(elapsed * 0.1) * 0.01).toFixed(2);
        telemetryVel.innerText = `${velV} km/s`;
      }

      // Earth rotation
      earthGroup.rotation.y += isExec ? 0.002 : 0.0005;

      // Ground station beam tracking active GS (Hyderabad)
      if (beamLineRef.current) {
        const gsPos = new THREE.Vector3();
        g_hyderabad.getWorldPosition(gsPos);
        const satPos = satMesh.position;
        const angleToSat = gsPos.angleTo(satPos);
        if (angleToSat < Math.PI / 3) {
          beamLine.visible = true;
          const posArray = new Float32Array([gsPos.x, gsPos.y, gsPos.z, satPos.x, satPos.y, satPos.z]);
          beamLine.geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
          beamLine.geometry.computeBoundingBox();
          beamLine.geometry.computeBoundingSphere();
        } else {
          beamLine.visible = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!containerRef.current || !renderer || !camera) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight || 350;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      if (rendererRef.current && rendererRef.current.domElement) {
        rendererRef.current.domElement.remove();
      }
      if (controlsRef.current) {
        controlsRef.current.dispose();
      }
    };
  }, [activeConj, cortexStatus]);

  // Stage Timeline CSS classes based on state
  const getStageTimelineClass = (stageNum: number) => {
    const status = stageStates[stageNum];
    if (status === 'completed') return 'bg-emerald-500/20 border-emerald-400 text-emerald-400 shadow-[0_0_8px_rgba(0,255,102,0.2)]';
    if (status === 'active') return 'bg-cyber-orange/20 border-cyber-orange text-cyber-orange shadow-[0_0_8px_rgba(255,153,0,0.2)] animate-pulse';
    if (status === 'blocked') return 'bg-cyber-red/20 border-cyber-red text-cyber-red';
    return 'bg-slate-950 border-slate-800 text-slate-500';
  };

  const getStageName = (stageNum: number) => {
    const names = [
      'Threat Detection',
      'Data Confidence',
      'Threat Classification',
      'Mission Impact Assessment',
      'Deorbit Reserve Enforcement',
      'Multi-Satellite Arbitration',
      'Maneuver Options',
      'Explainable CAM Debate',
      'Operator Decision',
      'What-If Sandbox',
      'Ground Station Contention',
      'Maneuver Execution',
      'Autonomous Replanning',
      'Learning Loop',
      'Mission Continuity Report'
    ];
    return names[stageNum - 1] || `Stage ${stageNum}`;
  };

  const getStageBadge = (stageNum: number) => {
    if (stageNum === 5) return 'NEW';
    if (stageNum === 6) return 'NEW';
    if (stageNum === 11) return 'NEW';
    if (stageNum === 13) return 'THE CORE INVENTION';
    if (stageNum === 14) return 'NEW';
    return null;
  };

  const toggleStagePanel = (stageNum: number) => {
    setExpandedPanels(prev => ({
      ...prev,
      [stageNum]: !prev[stageNum]
    }));
    setActiveDetailStage(stageNum);
  };

  const openStageDrawer = (stageNum: number) => {
    setActiveDetailStage(stageNum);
    setExpandedPanels(prev => ({
      ...prev,
      [stageNum]: true
    }));
    setTimeout(() => {
      const el = document.getElementById(`stage-panel-${stageNum}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  };

  return (
    <div className="h-[calc(100vh-56px)] w-full bg-[#030712] text-gray-100 flex flex-col overflow-hidden font-mono text-[12px] scanlines relative">
      {/* Toast Notification Container */}
      <div className="fixed top-14 right-6 z-[100] flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`p-3 rounded-lg border text-[12px] w-72 pointer-events-auto shadow-xl flex gap-2.5 ${
              t.type === 'success' ? 'bg-emerald-950/85 border-emerald-500/40 text-emerald-400' :
              t.type === 'warning' ? 'bg-cyber-orange/20 border-cyber-orange/40 text-cyber-orange' :
              t.type === 'error' ? 'bg-red-950/85 border-red-500/40 text-red-400' :
              'bg-slate-900/95 border-slate-700/85 text-cyber-blue'
            }`}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>{t.message}</div>
          </div>
        ))}
      </div>

      {/* 1. TOP STATUS BAR */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 p-3.5 sticky top-0 z-40 backdrop-blur-md h-14 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-black text-cyber-blue tracking-wider text-sm">
            <Radio className="w-4 h-4 text-cyber-blue animate-pulse" />
            <span>CORTEX</span>
          </div>
          <div className="text-[10.5px] text-gray-500 hidden lg:block tracking-widest uppercase border-l border-slate-800 pl-3">
            Cognitive Orbital Replanning & Threat Execution Engine
          </div>
        </div>

        {/* Dynamic telemetry state metrics */}
        <div className="flex items-center gap-5 text-[11px] text-slate-400">
          <div>
            STATUS: <span className={`font-black uppercase tracking-wider ${
              cortexStatus === 'ACTIVE' ? 'text-cyber-orange blink-text' :
              cortexStatus === 'EXECUTING' ? 'text-cyber-red animate-pulse' :
              cortexStatus === 'REPLANNING' ? 'text-cyber-blue animate-pulse' :
              'text-cyber-green'
            }`}>{cortexStatus}</span>
          </div>
          <div className="hidden sm:block">SAT: <span className="text-slate-200 font-bold">{currentSatName}</span></div>
          <div className="hidden md:block">HEALTH: <span className="text-cyber-green font-bold">94%</span></div>
          <div>FUEL: <span className="text-slate-200 font-bold">{fuelRemaining.toFixed(1)} kg</span></div>
          <div className="hidden sm:block">BATTERY: <span className="text-slate-200 font-bold">78%</span></div>
          <div className="hidden sm:block">RESERVE: <span className="text-cyber-green font-bold">{deorbitReserve}</span></div>
          <div className="hidden lg:block text-cyber-blue font-bold tracking-widest">{loopCycle}</div>
          <div className="hidden xl:block">STAGE: <span className="text-cyber-orange font-bold uppercase">{getStageName(activeDetailStage)}</span></div>
          <div className="hidden md:block font-bold text-cyber-red animate-pulse">TCA: {activeConj ? '37:00 MIN' : 'NOMINAL'}</div>
        </div>

        {/* Global Control Clocks & Satellite feed button */}
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <div className="hidden xl:flex items-center gap-2.5 text-gray-400 text-[10.5px] border-r border-slate-800 pr-3">
            <Clock className="w-3.5 h-3.5 text-cyber-blue" />
            <span>{utcTime}</span>
            <span>|</span>
            <span>{istTime}</span>
          </div>

          <button
            onClick={handleSimulateThreat}
            className="bg-cyber-blue hover:bg-cyber-blue/80 text-slate-950 font-black p-1.5 px-3 rounded text-[11.5px] uppercase tracking-wider shadow-glow-blue flex items-center gap-1.5 transition-all duration-300 mr-1.5"
          >
            <Activity className="w-3.5 h-3.5 animate-pulse" />
            SIMULATE THREAT
          </button>

          <button
            onClick={() => onNavigate('threatcenter')}
            className="bg-slate-900 hover:bg-slate-850 text-cyber-blue border border-cyber-blue/30 font-bold p-1.5 px-3 rounded text-[11.5px] uppercase tracking-wider flex items-center gap-1.5 transition-all duration-300"
          >
            <Eye className="w-3.5 h-3.5" />
            SATELLITE FEED
          </button>
        </div>
      </header>

      {/* Main Command-Center Layout */}
      <main className="flex-1 min-h-0 w-full max-w-[1600px] mx-auto p-4 flex gap-5 overflow-hidden">
        
        {/* LEFT COLUMN: 15 Collapsible Stage Panels */}
        <section className="flex-[8] flex flex-col min-h-0 bg-slate-950/40 border border-slate-900 rounded-xl p-4 overflow-y-auto">
          <div className="border-b border-slate-800 pb-3 mb-4 flex justify-between items-center shrink-0">
            <h3 className="text-sm font-black text-slate-100 uppercase tracking-wider flex items-center gap-2">
              <Brain className="w-5 h-5 text-cyber-blue animate-pulse" />
              CORTEX AI Loop: Autonomous 15-Stage Decision Workflow
            </h3>
            <span className={`text-[10px] px-2.5 py-0.5 rounded font-mono uppercase tracking-widest font-bold border ${
              cortexStatus === 'STANDBY' ? 'text-cyber-green border-cyber-green/20 bg-cyber-green/5' :
              cortexStatus === 'ACTIVE' ? 'text-cyber-orange border-cyber-orange/20 bg-cyber-orange/5 animate-pulse' :
              'text-cyber-red border-cyber-red/20 bg-cyber-red/5 animate-pulse'
            }`}>
              {cortexStatus === 'STANDBY' ? 'NOMINAL STANDBY' : 'ACTIVE RUN'}
            </span>
          </div>
          {cortexStatus === 'STANDBY' && (
            <div className="bg-[#0b1129]/80 border border-cyber-orange/30 p-4 rounded-xl mb-4 space-y-3.5 shadow-[0_0_20px_rgba(245,158,11,0.08)] animate-fadeIn">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-cyber-orange font-black tracking-widest text-xs uppercase flex items-center gap-1.5 font-mono">
                  <Brain className="w-4 h-4 text-cyber-orange animate-pulse" />
                  PENDING ORBITAL CONJUNCTION &mdash; DETECTED THREAT
                </span>
                <div className="flex items-center gap-3 font-mono">
                  <button
                    onClick={() => onNavigate('healing')}
                    className="text-[10px] text-cyber-blue hover:text-cyber-blue/80 font-bold uppercase tracking-wider transition-all duration-300 bg-cyber-blue/10 border border-cyber-blue/30 px-2 py-0.5 rounded shadow-glow-blue"
                  >
                    View Self-Healing Response &rarr;
                  </button>
                  <span className="text-[9.5px] text-gray-500 font-bold uppercase">TLE REGISTRY: CDM-2026-08492</span>
                </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Satellite Specs */}
                <div className="bg-slate-950/70 p-3 rounded-lg border border-slate-900 space-y-2">
                  <div className="text-[11px] font-bold text-cyber-blue uppercase border-b border-slate-900 pb-1 flex justify-between">
                    <span>Spacecraft Telemetry</span>
                    <span className="text-cyber-green font-bold">NOMINAL</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                    <div><span className="text-gray-500">Name:</span> <strong className="text-slate-200">{currentSatName}</strong></div>
                    <div><span className="text-gray-500">NORAD ID:</span> <strong className="text-slate-200">41335</strong></div>
                    <div><span className="text-gray-500">Altitude:</span> <strong className="text-slate-200">786.2 km</strong></div>
                    <div><span className="text-gray-500">Velocity:</span> <strong className="text-slate-200">7.53 km/s</strong></div>
                    <div><span className="text-gray-500">Fuel Budget:</span> <strong className="text-slate-200">{fuelRemaining.toFixed(1)} kg</strong></div>
                    <div><span className="text-gray-500">Orbit Type:</span> <strong className="text-slate-200">Sun-Sync LEO</strong></div>
                  </div>
                </div>

                {/* Threat Object Specs */}
                <div className="bg-slate-950/70 p-3 rounded-lg border border-slate-900 space-y-2">
                  <div className="text-[11px] font-bold text-cyber-red uppercase border-b border-slate-900 pb-1 flex justify-between">
                    <span>Threat Object Details</span>
                    <span className="text-cyber-red font-bold animate-pulse">HIGH RISK</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                    <div><span className="text-gray-500">Object ID:</span> <strong className="text-slate-200">{activeConj?.threat_object_name || 'Debris 48291'}</strong></div>
                    <div><span className="text-gray-500">Object Type:</span> <strong className="text-slate-300">{activeConj?.threat_object_type || 'Rocket Fragment'}</strong></div>
                    <div><span className="text-gray-500">Est. Mass:</span> <strong className="text-slate-200">{activeConj?.est_mass || '120 ± 25 kg'}</strong></div>
                    <div><span className="text-gray-500">Rel Velocity:</span> <strong className="text-cyber-red">{activeConj?.relative_velocity ? `${activeConj.relative_velocity} km/s` : '13.8 km/s'}</strong></div>
                    <div><span className="text-gray-500">Conjunction Pc:</span> <strong className="text-cyber-orange">{activeConj?.probability !== undefined ? (typeof activeConj.probability === 'number' ? `1 in ${Math.round(1 / activeConj.probability).toLocaleString()}` : activeConj.probability) : '1 in 4,500'}</strong></div>
                    <div><span className="text-gray-500">Miss Distance:</span> <strong className="text-cyber-red">{activeConj?.distance_km ? `${(activeConj.distance_km * 1000).toFixed(0)} meters` : '120 meters'}</strong></div>
                  </div>
                </div>
              </div>
              
              <div className="text-[9.5px] text-gray-500 leading-normal font-sans pt-1.5 border-t border-slate-900/60 flex justify-between items-center">
                <span>* Threat simulation package is armed. Click "SIMULATE THREAT" to initiate the CORTEX autonomous 15-stage mitigation loop.</span>
                <span className="text-cyber-orange font-bold font-mono animate-pulse">T-37M TO CLOSEST APPROACH</span>
              </div>
            </div>
          )}

          <div className="space-y-3.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(stageNum => {
              const status = stageStates[stageNum];
              const isExpanded = !!expandedPanels[stageNum];
              const isActive = status === 'active';
              
              return (
                <div 
                  key={stageNum}
                  id={`stage-panel-${stageNum}`}
                  className={`border rounded-lg transition-all duration-300 ${
                    isActive ? 'border-cyber-orange shadow-[0_0_15px_rgba(255,153,0,0.15)] bg-slate-950/75' :
                    status === 'completed' ? 'border-emerald-500/20 bg-slate-950/20' :
                    status === 'blocked' ? 'border-cyber-red/30 bg-slate-950/20' :
                    'border-slate-850 bg-slate-950/40 opacity-70 hover:opacity-100'
                  }`}
                >
                  {/* Panel Header */}
                  <div 
                    onClick={() => toggleStagePanel(stageNum)}
                    className="p-3 flex items-center justify-between cursor-pointer select-none font-mono"
                  >
                    <div className="flex items-center gap-2.5">
                      {status === 'completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-cyber-green shrink-0" />
                      ) : status === 'blocked' ? (
                        <AlertOctagon className="w-4 h-4 text-cyber-red shrink-0" />
                      ) : (
                        <span className={`w-5 h-5 rounded-full border flex items-center justify-center font-bold text-[10px] shrink-0 ${
                          isActive ? 'bg-cyber-orange border-cyber-orange text-slate-950' : 'border-slate-700 text-slate-400'
                        }`}>
                          {stageNum}
                        </span>
                      )}
                      <span className={`text-[12.5px] font-black uppercase tracking-wider ${
                        isActive ? 'text-cyber-orange' : 'text-slate-200'
                      }`}>
                        Stage {stageNum.toString().padStart(2, '0')} — {getStageName(stageNum)}
                      </span>
                      {getStageBadge(stageNum) && (
                        <span className="bg-purple-950/80 border border-purple-500/40 text-purple-300 font-bold px-2 py-0.5 rounded text-[8.5px] uppercase tracking-widest shrink-0 shadow-[0_0_8px_rgba(168,85,247,0.15)] ml-1">
                          {getStageBadge(stageNum)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className={`text-[9px] font-black tracking-widest px-2 py-0.5 rounded font-mono uppercase ${
                        status === 'completed' ? 'text-cyber-green bg-cyber-green/10 border border-cyber-green/20' :
                        status === 'active' ? 'text-cyber-orange bg-cyber-orange/10 border border-cyber-orange/30 animate-pulse' :
                        status === 'blocked' ? 'text-cyber-red bg-cyber-red/10 border border-cyber-red/30' :
                        'text-slate-500 bg-slate-900 border border-slate-850'
                      }`}>
                        {status}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {/* Panel Content */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden border-t border-slate-900 bg-slate-950/60"
                      >
                        <div className="p-3.5 space-y-3 text-left font-mono text-[11.5px] leading-relaxed text-slate-300">
                          {stageNum === 1 && (
                            <div className="space-y-2.5">
                              <p className="text-slate-400">Calculates approach vectors and collision risks for spacecraft catalogued tracks.</p>
                              {activeConj && activeConj.status !== 'resolved' && activeConj.status !== 'mitigated' ? (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-3 shadow-md animate-fadeIn">
                                  <div className="flex items-center justify-between border-b border-slate-900 pb-2">
                                    <span className="text-cyber-red font-black tracking-widest text-xs uppercase flex items-center gap-1.5 animate-pulse">
                                      <AlertOctagon className="w-4 h-4 text-cyber-red" />
                                      CRITICAL CONJUNCTION ALERT
                                    </span>
                                    <div className="flex items-center gap-3">
                                      <button
                                        onClick={() => onNavigate('healing')}
                                        className="text-[10px] text-cyber-blue hover:text-cyber-blue/80 font-bold uppercase tracking-wider transition-all duration-300 bg-cyber-blue/10 border border-cyber-blue/30 px-2 py-0.5 rounded shadow-glow-blue"
                                      >
                                        View Self-Healing Response &rarr;
                                      </button>
                                      <span className="text-[10px] text-gray-500 font-bold uppercase">{activeConj.cdm_id || 'CDM-2026-08492'}</span>
                                    </div>
                                  </div>
                                  
                                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[11px] leading-relaxed">
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Satellite</span>
                                      <span className="text-slate-100 font-bold">{currentSatName}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Threat Object</span>
                                      <span className="text-cyber-red font-bold">{activeConj.threat_object_name || 'Space Debris 48291'}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Time to closest approach</span>
                                      <span className="text-cyber-orange font-bold animate-pulse">{activeConj.closest_approach_time || '37 minutes'}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Miss Distance</span>
                                      <span className="text-slate-100 font-bold">{activeConj.distance_km ? `${(activeConj.distance_km * 1000).toFixed(0)} meters` : '120 meters'}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Collision Probability</span>
                                      <span className="text-cyber-red font-bold">{activeConj.probability !== undefined ? (typeof activeConj.probability === 'number' ? `1 in ${Math.round(1 / activeConj.probability).toLocaleString()}` : activeConj.probability) : '1 in 4,500'}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Relative Velocity</span>
                                      <span className="text-slate-100 font-bold">{activeConj.relative_velocity ? `${activeConj.relative_velocity} km/s` : '13.8 km/s'}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Threat Level</span>
                                      <span className="bg-cyber-red/20 border border-cyber-red/40 text-cyber-red font-bold px-1.5 py-0.5 rounded text-[9.5px] inline-block mt-0.5 uppercase tracking-wider">{activeConj.risk_level || 'HIGH'}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 uppercase block text-[8.5px]">Data Source</span>
                                      <span className="text-slate-300 font-bold">CelesTrak</span>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap gap-2 pt-2.5 border-t border-slate-900/60">
                                    <button
                                      onClick={() => {
                                        setStageStates(prev => ({ ...prev, 2: 'active', 3: 'active' }));
                                        setExpandedPanels(prev => ({ ...prev, 2: true, 3: true }));
                                        addToast('Expanding Stage 2 and Stage 3 for analysis', 'info');
                                      }}
                                      className="bg-slate-900 border border-slate-800 text-cyber-blue font-bold px-2.5 py-1 rounded uppercase hover:border-slate-700 tracking-wider text-[10px] transition-all"
                                    >
                                      Analyze Threat
                                    </button>
                                    <button
                                      onClick={() => {
                                        setStageStates(prev => ({ ...prev, 2: 'completed', 3: 'completed', 4: 'completed', 5: 'completed', 6: 'completed', 7: 'active' }));
                                        setExpandedPanels(prev => ({ ...prev, 7: true }));
                                        setTimeout(() => {
                                          const el = document.getElementById('stage-panel-7');
                                          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        }, 100);
                                        addToast('Jumping to Stage 7: Maneuver Options', 'info');
                                      }}
                                      className="bg-slate-900 border border-slate-800 text-cyber-blue font-bold px-2.5 py-1 rounded uppercase hover:border-slate-700 tracking-wider text-[10px] transition-all"
                                    >
                                      Generate Maneuver Options
                                    </button>
                                    <button
                                      onClick={() => {
                                        addToast(`Operator notification dispatched for ${currentSatName} / ${activeConj.threat_object_name || 'Space Debris 48291'} collision event.`, 'warning');
                                      }}
                                      className="bg-slate-900 border border-slate-800 text-cyber-blue font-bold px-2.5 py-1 rounded uppercase hover:border-slate-700 tracking-wider text-[10px] transition-all"
                                    >
                                      Notify Operator
                                    </button>
                                    <button
                                      onClick={() => {
                                        setStageStates(prev => ({ ...prev, 10: 'active' }));
                                        setExpandedPanels(prev => ({ ...prev, 10: true }));
                                        setTimeout(() => {
                                          const el = document.getElementById('stage-panel-10');
                                          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        }, 100);
                                        addToast('Jumping to Stage 10: What-If Sandbox', 'info');
                                      }}
                                      className="bg-slate-900 border border-slate-800 text-cyber-blue font-bold px-2.5 py-1 rounded uppercase hover:border-slate-700 tracking-wider text-[10px] transition-all"
                                    >
                                      Run What-If
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="bg-slate-950/40 border border-slate-900 p-4 rounded-xl flex items-center gap-3">
                                  <span className="w-2.5 h-2.5 rounded-full bg-cyber-green animate-pulse shadow-glow-green" />
                                  <span className="text-slate-300 font-bold uppercase tracking-wider text-[11px]">No active conjunctions. Monitoring 847 tracked objects.</span>
                                  <div className="ml-auto flex gap-1">
                                    {['Space-Track', 'CelesTrak', 'CDM Feed', 'Internal Simulator'].map(src => (
                                      <span key={src} className="bg-slate-900 border border-slate-850 text-gray-500 font-bold px-1.5 py-0.5 rounded text-[8px] uppercase tracking-wider">{src}</span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 2 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Performs sensor cross-source calibration and checks tracking freshness.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left">
                                  <div className="flex flex-col md:flex-row items-center gap-5 justify-between">
                                    <div className="flex items-center gap-4">
                                      {/* SVG Circular Progress Ring */}
                                      <div className="relative w-14 h-14 shrink-0">
                                        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                                          <path
                                            className="text-slate-900"
                                            strokeWidth="2.5"
                                            stroke="currentColor"
                                            fill="none"
                                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                          />
                                          <path
                                            className="text-cyber-blue"
                                            strokeWidth="2.5"
                                            strokeDasharray="91, 100"
                                            strokeLinecap="round"
                                            stroke="currentColor"
                                            fill="none"
                                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                          />
                                        </svg>
                                        <div className="absolute inset-0 flex items-center justify-center text-slate-100 font-black text-xs">
                                          91%
                                        </div>
                                      </div>
                                      <div>
                                        <h4 className="font-bold text-slate-200">Data Confidence: 91%</h4>
                                        <p className="text-[10px] text-gray-500 uppercase mt-0.5">Tracking Source: CelesTrak · Updated 14m ago</p>
                                      </div>
                                    </div>

                                    <div className="text-right md:border-l md:border-slate-800 md:pl-5">
                                      <span className="text-[9.5px] text-gray-500 block uppercase">TLE Age</span>
                                      <span className="text-slate-100 font-bold text-xs">2.4 hours</span>
                                    </div>

                                    <div>
                                      <span className="bg-cyber-green/20 border border-cyber-green/40 text-cyber-green font-bold px-2 py-0.5 rounded text-[10px] uppercase tracking-wider">GREEN</span>
                                    </div>
                                  </div>

                                  {/* Threshold state */}
                                  <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-850/50 text-[10.5px] text-slate-400">
                                    <span className="text-cyber-green font-bold">GREEN (≥80%):</span> "Data is fresh. Maneuver decisions are reliable."
                                  </div>

                                  {/* TLE Age Timeline Bar */}
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-[8.5px] text-gray-500 uppercase">
                                      <span>0 hours</span>
                                      <span className="text-cyber-orange">4h Marker (Amber)</span>
                                      <span className="text-cyber-red">8h Marker (Red)</span>
                                      <span>12 hours</span>
                                    </div>
                                    <div className="relative h-1.5 w-full bg-slate-900 rounded overflow-hidden border border-slate-850">
                                      <div className="absolute left-0 top-0 bottom-0 bg-cyber-blue" style={{ width: '20%' }} />
                                      <div className="absolute left-[33.33%] top-0 bottom-0 w-0.5 bg-cyber-orange/45" />
                                      <div className="absolute left-[66.66%] top-0 bottom-0 w-0.5 bg-cyber-red/45" />
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between border-t border-slate-900/60 pt-3">
                                    <button
                                      onClick={handleRequestTracking}
                                      className="bg-slate-900 border border-slate-800 text-cyber-blue font-bold px-2.5 py-1 rounded uppercase hover:border-slate-700 tracking-wider text-[10px] transition-all"
                                    >
                                      Request Updated Tracking Data
                                    </button>

                                    <details className="group shrink-0">
                                      <summary className="list-none flex items-center gap-1 cursor-pointer text-gray-500 hover:text-slate-300 select-none text-[9.5px] uppercase font-bold">
                                        Why this matters <ChevronDown className="w-3 h-3 transition-transform group-open:rotate-180" />
                                      </summary>
                                      <p className="mt-2 text-[10.5px] text-gray-400 max-w-sm bg-slate-900/50 p-2.5 rounded border border-slate-850 text-left leading-normal font-sans">
                                        No production system currently shows operators how stale their conjunction assessment is. CORTEX attaches a freshness score to every threat so operators know exactly how much to trust the data.
                                      </p>
                                    </details>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 3 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Assigns threat severity scores based on collision parameters and geometry class.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left">
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse text-[10.5px]">
                                      <thead>
                                        <tr className="border-b border-slate-900 text-gray-500 uppercase text-[9px]">
                                          <th className="pb-1.5 font-bold">Factor</th>
                                          <th className="pb-1.5 font-bold">Value</th>
                                          <th className="pb-1.5 font-bold text-right">Score / status</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-900/50 text-slate-300">
                                        <tr>
                                          <td className="py-2">Collision Probability</td>
                                          <td className="py-2">{activeConj?.probability !== undefined ? (typeof activeConj.probability === 'number' ? `1 in ${Math.round(1 / activeConj.probability).toLocaleString()}` : activeConj.probability) : '1 in 4,500'}</td>
                                          <td className="py-2 text-right text-cyber-red font-bold">HIGH</td>
                                        </tr>
                                        <tr>
                                          <td className="py-2">Miss Distance</td>
                                          <td className="py-2">{activeConj?.distance_km ? `${(activeConj.distance_km * 1000).toFixed(0)} meters` : '120 meters'}</td>
                                          <td className="py-2 text-right text-cyber-red font-bold">CRITICAL</td>
                                        </tr>
                                        <tr>
                                          <td className="py-2">Time to Closest Approach</td>
                                          <td className="py-2">{activeConj?.closest_approach_time || '37 min'}</td>
                                          <td className="py-2 text-right text-cyber-red font-bold">HIGH</td>
                                        </tr>
                                        <tr>
                                          <td className="py-2">Relative Velocity</td>
                                          <td className="py-2">{activeConj?.relative_velocity ? `${activeConj.relative_velocity} km/s` : '13.8 km/s'}</td>
                                          <td className="py-2 text-right text-cyber-red font-bold">SEVERE</td>
                                        </tr>
                                        <tr>
                                          <td className="py-2">Data Confidence</td>
                                          <td className="py-2">91%</td>
                                          <td className="py-2 text-right text-cyber-green font-bold">GREEN</td>
                                        </tr>
                                        <tr>
                                          <td className="py-2">Object Uncertainty</td>
                                          <td className="py-2">Low</td>
                                          <td className="py-2 text-right text-cyber-green font-bold">LOW</td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </div>

                                  <div className="bg-slate-900/40 p-3.5 rounded-lg border border-slate-850 flex flex-col items-center justify-center text-center space-y-1">
                                    <span className="text-gray-500 uppercase text-[8.5px] font-bold">Final Classification</span>
                                    <span className="bg-cyber-red/20 border border-cyber-red/40 text-cyber-red font-black px-3.5 py-0.5 rounded text-[11px] tracking-wider uppercase shadow-[0_0_10px_rgba(255,0,85,0.15)] animate-pulse">
                                      THREAT LEVEL: {activeConj?.risk_level || 'HIGH'}
                                    </span>
                                    <p className="text-[9.5px] text-slate-400 mt-1 max-w-md font-sans">
                                      Reason: Low miss distance + high relative velocity + medium data confidence
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 4 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Evaluates payload risks, schedule disruptions, and potential operational losses.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {/* Left Column: Fuel & Resources */}
                                    <div className="space-y-3">
                                      <h4 className="font-bold text-slate-200 border-b border-slate-900 pb-1.5 uppercase text-[9.5px]">Fuel & Resources</h4>
                                      
                                      <div className="space-y-2.5">
                                        <div className="space-y-1">
                                          <div className="flex justify-between text-[10px]">
                                            <span className="text-gray-400">Fuel Before Maneuver</span>
                                            <span className="text-slate-200 font-bold">{fuelRemaining.toFixed(1)} kg</span>
                                          </div>
                                          <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden">
                                            <div className="h-full bg-cyber-blue" style={{ width: `${(fuelRemaining / 100) * 100}%` }} />
                                          </div>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="flex justify-between text-[10px]">
                                            <span className="text-gray-400 text-cyber-orange">Estimated Burn Fuel</span>
                                            <span className="text-cyber-orange font-bold">4 kg</span>
                                          </div>
                                          <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden">
                                            <div className="h-full bg-cyber-orange" style={{ width: '4%' }} />
                                          </div>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="flex justify-between text-[10px]">
                                            <span className="text-gray-400">Fuel After Maneuver</span>
                                            <span className="text-slate-200 font-bold">{(fuelRemaining - 4).toFixed(1)} kg</span>
                                          </div>
                                          <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden">
                                            <div className="h-full bg-cyber-blue" style={{ width: `${((fuelRemaining - 4) / 100) * 100}%` }} />
                                          </div>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="flex justify-between text-[10px]">
                                            <span className="text-gray-400 text-cyber-red">Required Deorbit Reserve</span>
                                            <span className="text-cyber-red font-bold">18 kg</span>
                                          </div>
                                          <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden">
                                            <div className="h-full bg-cyber-red" style={{ width: '18%' }} />
                                          </div>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-900/60 text-[10px]">
                                        <div>
                                          <span className="text-gray-500 uppercase block text-[8px]">Regulatory Status</span>
                                          <span className="bg-cyber-green/20 text-cyber-green font-bold px-1 rounded text-[8.5px] uppercase inline-block mt-0.5">SAFE</span>
                                        </div>
                                        <div>
                                          <span className="text-gray-500 uppercase block text-[8px]">Battery Level</span>
                                          <span className="text-slate-200 font-bold">78%</span>
                                        </div>
                                        <div>
                                          <span className="text-gray-500 uppercase block text-[8px]">GS Contact</span>
                                          <span className="text-slate-200 font-bold">18:40 IST</span>
                                        </div>
                                        <div>
                                          <span className="text-gray-500 uppercase block text-[8px]">Next Downlink</span>
                                          <span className="text-slate-200 font-bold">19:12 IST</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Right Column: Affected Tasks */}
                                    <div className="space-y-3">
                                      <h4 className="font-bold text-slate-200 border-b border-slate-900 pb-1.5 uppercase text-[9.5px]">Affected Tasks</h4>
                                      
                                      <div className="space-y-2 text-[10.5px]">
                                        <div className="flex items-center justify-between p-2 bg-slate-900/40 rounded border border-slate-850">
                                          <div className="flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-cyber-orange shrink-0" />
                                            <span className="font-bold text-slate-300">Flood Monitoring</span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <span className="bg-cyber-orange/20 border border-cyber-orange/30 text-cyber-orange font-bold px-1 py-0.5 rounded text-[8px] uppercase">DELAYED</span>
                                            <span className="text-gray-400 font-bold text-[9px]">+6h</span>
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between p-2 bg-slate-900/40 rounded border border-slate-850">
                                          <div className="flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-cyber-orange shrink-0" />
                                            <span className="font-bold text-slate-300">Agriculture Scan</span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <span className="bg-cyber-orange/20 border border-cyber-orange/30 text-cyber-orange font-bold px-1 py-0.5 rounded text-[8px] uppercase">RESCHEDULED</span>
                                            <span className="text-gray-400 font-bold text-[9px]">Next Pass</span>
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between p-2 bg-slate-900/40 rounded border border-slate-850">
                                          <div className="flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-cyber-red shrink-0" />
                                            <span className="font-bold text-slate-300">Night Imaging Pass</span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <span className="bg-cyber-red/20 border border-cyber-red/30 text-cyber-red font-bold px-1 py-0.5 rounded text-[8px] uppercase">AT RISK</span>
                                            <span className="text-gray-400 font-bold text-[9px]">Fuel-dependent</span>
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between p-2 bg-slate-900/40 rounded border border-slate-850">
                                          <div className="flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-cyber-red shrink-0" />
                                            <span className="font-bold text-slate-300">Downlink Window 3</span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <span className="bg-cyber-red/20 border border-cyber-red/30 text-cyber-red font-bold px-1 py-0.5 rounded text-[8px] uppercase">MISSED</span>
                                            <span className="text-gray-400 font-bold text-[9px]">-1 window</span>
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Bottom: Success Prediction */}
                                  <div className="border-t border-slate-900/60 pt-3 space-y-1.5 text-[10.5px]">
                                    <div className="flex justify-between font-bold">
                                      <span className="text-slate-300">Mission Success Score Prediction</span>
                                      <span className="text-cyber-green">94%</span>
                                    </div>
                                    <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden">
                                      <div className="h-full bg-cyber-green" style={{ width: '94%' }} />
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 5 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Verifies remaining orbital fuel budgets against legally mandated deorbit guidelines.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-3">
                                      <div className="bg-slate-900 p-3 rounded-lg border border-slate-850 text-[10px] leading-normal font-mono">
                                        <div className="text-cyber-blue font-bold tracking-wider uppercase border-b border-slate-800 pb-1 mb-2">HARD CONSTRAINT CHECK</div>
                                        <div className="text-gray-500">Constraint Rule:</div>
                                        <div className="text-slate-300 font-bold">Fuel After Maneuver ≥ Required Deorbit Reserve</div>
                                        
                                        <div className="mt-3 text-gray-500">Current Assessment:</div>
                                        <div className="grid grid-cols-2 gap-x-2 text-slate-300 mt-1">
                                          <span>Fuel After Maneuver:</span><span className="font-bold text-slate-100">{(fuelRemaining - 4).toFixed(1)} kg</span>
                                          <span>Required Reserve:</span><span className="font-bold text-slate-100">18.0 kg</span>
                                          <span>Margin:</span><span className="font-bold text-cyber-green">+{(fuelRemaining - 4 - 18).toFixed(1)} kg</span>
                                          <span>Status:</span><span className="font-bold text-cyber-green uppercase">SAFE ✓</span>
                                        </div>
                                      </div>

                                      <div className="bg-red-950/20 p-3 rounded-lg border border-red-900/40 text-[10px] leading-normal font-mono">
                                        <div className="text-cyber-red font-bold uppercase border-b border-red-950/80 pb-1 mb-2">VIOLATION CRITERIA (OPTION G)</div>
                                        <div className="text-cyber-red font-bold uppercase tracking-wider">OPTION BLOCKED</div>
                                        <div className="text-slate-400 mt-1">
                                          This maneuver reduces fuel to 16 kg.<br/>
                                          Required deorbit reserve: 18 kg.<br/>
                                          <span className="text-cyber-red font-bold">Regulatory Safety Constraint: FAILED ✗</span><br/>
                                          <span className="text-cyber-red font-bold">FCC/ITU Compliance: VIOLATION</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Fuel Gauge Vertical */}
                                    <div className="bg-slate-900/40 p-3.5 rounded-lg border border-slate-850 flex flex-col justify-between">
                                      <span className="text-slate-300 font-bold uppercase text-[9.5px] border-b border-slate-900 pb-1 mb-2">Fuel Gauge Floor Chart</span>
                                      
                                      <div className="flex gap-4 items-center">
                                        <div className="w-8 h-32 bg-slate-950 rounded border border-slate-800 flex flex-col-reverse overflow-hidden relative shrink-0">
                                          <div className="h-[37.5%] bg-cyber-red/30 border-t border-cyber-red/70 relative">
                                            <span className="absolute inset-0 flex items-center justify-center text-[7.5px] font-bold text-cyber-red rotate-90 truncate uppercase leading-none">LIMIT</span>
                                          </div>
                                          <div className="h-[8.33%] bg-cyber-orange/30 border-t border-cyber-orange/70" />
                                          <div className="h-[54.17%] bg-cyber-blue/30 relative">
                                            <div className="absolute bottom-[84%] left-0 right-0 h-0.5 bg-cyber-blue shadow-glow-blue border-y border-white" />
                                          </div>
                                        </div>

                                        <div className="text-[10px] space-y-1 font-sans text-slate-400 text-left leading-normal">
                                          <div><span className="w-2 h-2 inline-block bg-cyber-blue/50 border border-cyber-blue mr-1.5 rounded" /><strong>Ops Fuel:</strong> For CAM burns ({(fuelRemaining - 4).toFixed(1)}kg)</div>
                                          <div><span className="w-2 h-2 inline-block bg-cyber-orange/50 border border-cyber-orange mr-1.5 rounded" /><strong>Buffer:</strong> Warning buffer (18–22kg)</div>
                                          <div><span className="w-2 h-2 inline-block bg-cyber-red/50 border border-cyber-red mr-1.5 rounded" /><strong>Deorbit Floor:</strong> Hard floor (18kg limit)</div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  <details className="group border-t border-slate-900/60 pt-3">
                                    <summary className="list-none flex items-center gap-1 cursor-pointer text-gray-500 hover:text-slate-300 select-none text-[9.5px] uppercase font-bold">
                                      Why this matters <ChevronDown className="w-3 h-3 transition-transform group-open:rotate-180" />
                                    </summary>
                                    <p className="mt-2 text-[10px] text-gray-400 max-w-2xl bg-slate-900/50 p-2.5 rounded border border-slate-850 text-left leading-normal font-sans">
                                      FCC and ITU require satellites to retain sufficient fuel for controlled deorbit. No scheduling or CAM system currently enforces this as a hard constraint. CORTEX blocks any maneuver that would breach this floor.
                                    </p>
                                  </details>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 6 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Runs multi-criteria scoring to choose which constellation satellite should maneuver.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="text-[10px] text-gray-500 uppercase font-black tracking-widest border-b border-slate-900 pb-1.5">ARBITRATION ANALYSIS: {currentSatName} vs ImagingSat-07</div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {/* Sat A */}
                                    <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-850">
                                      <h5 className="font-bold text-slate-200 uppercase text-[10.5px] mb-2">Satellite A — {currentSatName}</h5>
                                      <div className="grid grid-cols-2 gap-y-1.5 text-[10.5px] text-slate-400">
                                        <span>Fuel Budget:</span><span className="font-bold text-slate-200">{fuelRemaining.toFixed(1)} kg</span>
                                        <span>Mission Priority:</span><span className="font-bold text-cyber-red">HIGH</span>
                                        <span>Maneuver Cost:</span><span className="font-bold text-slate-200">4 kg</span>
                                        <span>Fuel After:</span><span className="font-bold text-slate-200">{(fuelRemaining - 4).toFixed(1)} kg</span>
                                        <span>Reserve Margin:</span><span className="font-bold text-cyber-green">+{(fuelRemaining - 4 - 18).toFixed(1)} kg</span>
                                        <span>GS Visibility:</span><span className="font-bold text-slate-200">YES</span>
                                        <span>Arbitration Score:</span><span className="font-bold text-slate-200">72/100</span>
                                      </div>
                                    </div>

                                    {/* Sat B */}
                                    <div className="bg-slate-900/40 p-3 rounded-lg border border-cyber-blue/35 relative overflow-hidden shadow-[0_0_10px_rgba(0,240,255,0.05)]">
                                      <div className="absolute top-0 right-0 bg-cyber-blue text-slate-950 font-black px-2 py-0.5 text-[7px] uppercase tracking-wider rounded-bl">RECOMMENDED</div>
                                      <h5 className="font-bold text-cyber-blue uppercase text-[10.5px] mb-2">Satellite B — ImagingSat-07</h5>
                                      <div className="grid grid-cols-2 gap-y-1.5 text-[10.5px] text-slate-400">
                                        <span>Fuel Budget:</span><span className="font-bold text-slate-200">72 kg</span>
                                        <span>Mission Priority:</span><span className="font-bold text-cyber-orange">MEDIUM</span>
                                        <span>Maneuver Cost:</span><span className="font-bold text-slate-200">2 kg</span>
                                        <span>Fuel After:</span><span className="font-bold text-slate-200">70 kg</span>
                                        <span>Reserve Margin:</span><span className="font-bold text-cyber-green">+48 kg</span>
                                        <span>GS Visibility:</span><span className="font-bold text-slate-200">YES</span>
                                        <span>Arbitration Score:</span><span className="font-bold text-cyber-blue font-black">89/100</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Recommendation card */}
                                  <div className="bg-slate-900 p-3.5 rounded-lg border border-slate-800 space-y-1">
                                    <div className="text-[10px] text-cyber-blue font-bold uppercase tracking-wide">ARBITRATION RECOMMENDATION</div>
                                    <div className="text-slate-100 font-bold text-[11.5px]">ImagingSat-07 recommended to maneuver.</div>
                                    <p className="text-[10.5px] text-slate-400 font-sans leading-normal">
                                      Reason: Higher fuel margin (+48 kg vs +{(fuelRemaining - 4 - 18).toFixed(1)} kg), lower mission priority, lower maneuver cost (2 kg vs 4 kg), equivalent ground visibility.
                                    </p>
                                    <div className="text-[9.5px] text-gray-500 uppercase font-black pt-1">
                                      Arbitration Score Confidence: <span className="text-cyber-green">89%</span>
                                    </div>
                                  </div>

                                  {/* Weight factors */}
                                  <div className="space-y-1.5 pt-2 border-t border-slate-900/60">
                                    <span className="text-[9.5px] text-gray-500 uppercase font-black block">Arbitration Criteria Weights</span>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[10px] text-slate-400">
                                      <div><span className="block font-bold text-slate-300">Fuel Margin after:</span> 35% Weight</div>
                                      <div><span className="block font-bold text-slate-300">Priority Protection:</span> 30% Weight</div>
                                      <div><span className="block font-bold text-slate-300">Maneuver Cost:</span> 20% Weight</div>
                                      <div><span className="block font-bold text-slate-300">GS Visibility:</span> 15% Weight</div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 7 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Generates candidate avoidance vectors and verifies regulatory limits.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                                    {(() => {
                                      const optionsList = maneuverOptions.length > 0 ? maneuverOptions : [
                                        { option_code: 'OP-A', name: 'Along-Track Burn', purpose: 'Speed up or slow down satellite to pass danger zone at different time.', good_for: 'Low fuel usage · Preserving orbit shape · Adequate warning time', delta_v_ms: 0.05, fuel_label: 'Very Low', safety_score: 91, new_miss_distance_km: 2.8, mission_delay_minutes: 25, tasks_lost: 2, risk_after_maneuver: 'LOW', deorbit_reserve_status: 'SAFE', blocked: false },
                                        { option_code: 'OP-B', name: 'Radial Burn', purpose: 'Move satellite slightly higher or lower in orbit.', good_for: 'Short warning time · Quick avoidance · Small correction', delta_v_ms: 0.08, fuel_label: 'Low', safety_score: 94, new_miss_distance_km: 3.4, mission_delay_minutes: 18, tasks_lost: 1, risk_after_maneuver: 'LOW', deorbit_reserve_status: 'SAFE', recommended: true, blocked: false },
                                        { option_code: 'OP-C', name: 'Cross-Track Burn', purpose: 'Move satellite sideways relative to orbit path.', good_for: 'High-risk conjunction · Extra separation · Side-angle debris', delta_v_ms: 0.15, fuel_label: 'Medium', safety_score: 99, new_miss_distance_km: 7.2, mission_delay_minutes: 40, tasks_lost: 4, risk_after_maneuver: 'VERY LOW', deorbit_reserve_status: 'SAFE', blocked: false },
                                        { option_code: 'OP-D', name: 'Combined Burn', purpose: 'Combine along-track and radial correction.', good_for: 'Complex conjunction geometry · Balanced risk · Precise orbit shaping', delta_v_ms: 0.11, fuel_label: 'Medium', safety_score: 97, new_miss_distance_km: 5.1, mission_delay_minutes: 35, tasks_lost: 2, risk_after_maneuver: 'VERY LOW', deorbit_reserve_status: 'SAFE', blocked: false },
                                        { option_code: 'OP-E', name: 'Delayed Burn', purpose: 'Wait for better tracking data before maneuvering.', good_for: 'Old TLE data · Low-confidence threat · Time available', delta_v_ms: 0.06, fuel_label: 'Low', safety_score: 86, new_miss_distance_km: 1.9, mission_delay_minutes: 20, tasks_lost: 1, risk_after_maneuver: 'MEDIUM (until data update)', deorbit_reserve_status: 'SAFE', blocked: false },
                                        { option_code: 'OP-F', name: 'No Burn / Monitor Only', purpose: 'Continue tracking without maneuvering.', good_for: 'Low-risk conjunction · Possible false alarm · Fuel conservation', delta_v_ms: 0.0, fuel_label: 'None', safety_score: 55, new_miss_distance_km: 0.12, mission_delay_minutes: 0, tasks_lost: 0, risk_after_maneuver: 'MEDIUM', deorbit_reserve_status: 'SAFE', blocked: false },
                                        { option_code: 'OP-G', name: 'Safe Mode + Maneuver', purpose: 'Pause all mission tasks, protect satellite, execute burn.', good_for: 'Critical threat · Low battery · Emergency response', delta_v_ms: 0.12, fuel_label: 'Medium', safety_score: 98, new_miss_distance_km: 6.8, mission_delay_minutes: 60, tasks_lost: 3, risk_after_maneuver: 'MINIMAL', deorbit_reserve_status: 'BLOCKED', blocked: true }
                                      ];

                                      return optionsList.map(opt => {
                                        const isSelected = selectedOptionId === (opt._id || opt.id || opt.option_code);
                                        const isBlocked = opt.blocked;
                                        
                                        return (
                                          <div
                                            key={opt.option_code}
                                            className={`p-3 border rounded-xl relative transition-all duration-300 flex flex-col justify-between ${
                                              isBlocked ? 'border-red-900/60 bg-red-950/10 opacity-50' :
                                              isSelected ? 'border-cyber-blue bg-slate-900/60 shadow-[0_0_12px_rgba(0,240,255,0.1)]' :
                                              'border-slate-850 bg-slate-950/40 hover:border-slate-700'
                                            }`}
                                          >
                                            <div>
                                              <div className="absolute top-2 right-2 flex gap-1 items-center">
                                                {opt.recommended && (
                                                  <span className="bg-cyber-blue text-slate-950 font-black px-1.5 py-0.5 text-[7px] rounded uppercase tracking-widest">
                                                    JUDGE RECOMMENDED
                                                  </span>
                                                )}
                                                {isBlocked && (
                                                  <span className="bg-cyber-red/20 border border-cyber-red/40 text-cyber-red font-black px-1.5 py-0.5 text-[7px] rounded uppercase tracking-widest">
                                                    BLOCKED
                                                  </span>
                                                )}
                                              </div>

                                              <div className="font-bold text-slate-200 text-xs border-b border-slate-900 pb-1.5 mb-2 flex items-center gap-1.5">
                                                <span className="text-cyber-blue text-[11px] font-black">{opt.option_code}</span>
                                                <span>{opt.name}</span>
                                              </div>

                                              <p className="text-[10px] text-slate-300 italic leading-snug font-sans">{opt.purpose}</p>
                                              <div className="text-[9.5px] text-gray-500 font-bold mt-1.5">
                                                Good for: <span className="text-slate-400 font-normal font-sans">{opt.good_for}</span>
                                              </div>

                                              {/* Metrics Grid */}
                                              <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 mt-3 text-[10px] border-t border-slate-900/50 pt-2 text-slate-400">
                                                <div><span>Delta-V:</span> <strong className="text-slate-200">{opt.delta_v_ms} m/s</strong></div>
                                                <div><span>Fuel Cost:</span> <strong className="text-slate-200">{opt.fuel_label || `${opt.fuel_cost_kg} kg`}</strong></div>
                                                <div className="col-span-2">
                                                  <span>Safety Score:</span> <strong className="text-slate-200">{opt.safety_score}%</strong>
                                                  <div className="h-1 w-full bg-slate-900 rounded-full mt-0.5 overflow-hidden">
                                                    <div className="h-full bg-cyber-green" style={{ width: `${opt.safety_score}%` }} />
                                                  </div>
                                                </div>
                                                <div><span>Miss Dist:</span> <strong className="text-slate-200">{opt.new_miss_distance_km} km</strong></div>
                                                <div><span>Delay:</span> <strong className="text-slate-200">{opt.mission_delay_minutes} min</strong></div>
                                                <div><span>Tasks Lost:</span> <strong className="text-cyber-red font-bold">{opt.tasks_lost}</strong></div>
                                                <div><span>Risk After:</span> <span className={`font-bold ${opt.risk_after_maneuver?.includes('LOW') || opt.risk_after_maneuver?.includes('MINIMAL') ? 'text-cyber-green' : 'text-cyber-orange'}`}>{opt.risk_after_maneuver}</span></div>
                                                <div className="col-span-2">
                                                  <span>Deorbit:</span> <span className={`font-black uppercase tracking-wider ${opt.deorbit_reserve_status === 'SAFE' ? 'text-cyber-green' : 'text-cyber-red'}`}>{opt.deorbit_reserve_status}</span>
                                                </div>
                                              </div>
                                            </div>

                                            {!isBlocked && (
                                              <button
                                                onClick={() => {
                                                  const id = opt._id || opt.id || opt.option_code;
                                                  setSelectedOptionId(id);
                                                  addToast(`Selected ${opt.name} (${opt.option_code})`, 'info');
                                                }}
                                                className={`w-full mt-3 p-1.5 rounded text-[10px] font-bold uppercase transition-all ${
                                                  isSelected ? 'bg-cyber-blue text-slate-950 font-black' : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-700'
                                                }`}
                                              >
                                                {isSelected ? 'Selected ✓' : 'Select This Option'}
                                              </button>
                                            )}
                                          </div>
                                        );
                                      });
                                    })()}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 8 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Engages committee agents (Fuel, Safety, Mission) to deliberate candidate scores.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {/* Agent Fuel */}
                                    <div className="bg-slate-900/40 p-3 rounded-lg border-l-4 border-cyber-green border border-slate-850 text-left space-y-1.5">
                                      <h5 className="font-bold text-cyber-green text-[11px] uppercase">Fuel-Conservative Agent</h5>
                                      <div className="text-[9px] text-gray-500 uppercase font-black">Priority: Min ΔV · Max satellite lifetime</div>
                                      <div className="text-[10px] text-slate-300">
                                        <strong>Recommends:</strong> <span className="text-cyber-blue font-bold">Option A — Along-Track Burn</span>
                                      </div>
                                      <p className="text-[10px] text-slate-400 font-sans leading-relaxed">
                                        Lowest fuel consumption at 0.05 m/s. Preserves {(fuelRemaining - 4 - 18).toFixed(1)} kg margin above deorbit reserve. Extends operational lifetime by approximately 8 additional weeks.
                                      </p>
                                      <div className="text-[9.5px] text-gray-500 uppercase font-black">
                                        Confidence: <span className="text-cyber-green">84%</span>
                                      </div>
                                    </div>

                                    {/* Agent Safety */}
                                    <div className="bg-slate-900/40 p-3 rounded-lg border-l-4 border-cyber-red border border-slate-850 text-left space-y-1.5">
                                      <h5 className="font-bold text-cyber-red text-[11px] uppercase">Risk-Averse Agent</h5>
                                      <div className="text-[9px] text-gray-500 uppercase font-black">Priority: Max miss distance · Lowest Pc</div>
                                      <div className="text-[10px] text-slate-300">
                                        <strong>Recommends:</strong> <span className="text-cyber-blue font-bold">Option C — Cross-Track Burn</span>
                                      </div>
                                      <p className="text-[10px] text-slate-400 font-sans leading-relaxed">
                                        Achieves 7.2 km miss distance — 60x current. Reduces Pc to near-zero. Cross-track geometry optimal for this debris trajectory.
                                      </p>
                                      <div className="text-[9.5px] text-gray-500 uppercase font-black">
                                        Confidence: <span className="text-cyber-red">91%</span>
                                      </div>
                                    </div>

                                    {/* Agent Mission */}
                                    <div className="bg-slate-900/40 p-3 rounded-lg border-l-4 border-cyber-orange border border-slate-850 text-left space-y-1.5">
                                      <h5 className="font-bold text-cyber-orange text-[11px] uppercase">Mission-First Agent</h5>
                                      <div className="text-[9px] text-gray-500 uppercase font-black">Priority: Protect observations · Min schedule lag</div>
                                      <div className="text-[10px] text-slate-300">
                                        <strong>Recommends:</strong> <span className="text-cyber-blue font-bold">Option B — Radial Burn</span>
                                      </div>
                                      <p className="text-[10px] text-slate-400 font-sans leading-relaxed">
                                        Only 1 task lost vs 4 for Cross-Track. 18-minute delay preserves flood monitoring pass. Ground station window maintained.
                                      </p>
                                      <div className="text-[9.5px] text-gray-500 uppercase font-black">
                                        Confidence: <span className="text-cyber-orange">88%</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Judge verdict */}
                                  <div className="bg-slate-900 p-4 rounded-lg border border-cyber-blue/25 text-left space-y-3">
                                    <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
                                      <span className="text-cyber-blue font-black tracking-widest text-xs uppercase flex items-center gap-1.5">
                                        <Brain className="w-4 h-4 text-cyber-blue" />
                                        JUDGE DECISION VERDICT
                                      </span>
                                      <span className="bg-cyber-blue/20 text-cyber-blue font-black px-2 py-0.5 rounded text-[10px] uppercase">
                                        Option B — Radial Burn
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                      <div className="md:col-span-2 space-y-1.5">
                                        <span className="text-[9.5px] text-gray-500 uppercase font-black block">Decision Scoring Matrix</span>
                                        <div className="space-y-1 text-[10.5px]">
                                          <div className="flex justify-between"><span>Option A (Along-Track):</span> <span>Fuel 95 · Safety 78 · Mission 82 · <strong>Weighted: 84.2</strong></span></div>
                                          <div className="flex justify-between text-cyber-blue"><span>Option B (Radial):</span> <span>Fuel 82 · Safety 88 · Mission 94 · <strong>Weighted: 87.6  ← WINNER</strong></span></div>
                                          <div className="flex justify-between"><span>Option C (Cross-Track):</span> <span>Fuel 61 · Safety 99 · Mission 64 · <strong>Weighted: 74.3</strong></span></div>
                                        </div>
                                      </div>

                                      <div className="space-y-1.5 border-l border-slate-800 pl-4">
                                        <span className="text-[9.5px] text-gray-500 uppercase font-black block">Judge Scoring Weights</span>
                                        <div className="text-[10px] space-y-0.5 text-slate-400">
                                          <div>Safety / Risk Reduction: <span className="text-slate-200 font-bold">40%</span></div>
                                          <div>Fuel Conservation: <span className="text-slate-200 font-bold">35%</span></div>
                                          <div>Mission Continuity: <span className="text-slate-200 font-bold">25%</span></div>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-300 leading-relaxed font-sans">
                                      <strong>Verdict:</strong> Radial Burn achieves the best weighted balance across all three objectives. Safety score of 94% exceeds mission threshold. Fuel remains {(fuelRemaining - 4 - 18).toFixed(1)} kg above deorbit reserve. Only one observation task is lost — the flood monitoring pass is preserved, which is the highest-priority active task.
                                    </div>
                                    
                                    <div className="flex items-center justify-between text-[9px] text-gray-500 uppercase font-bold pt-1">
                                      <span>Judge Arbitration Confidence: <span className="text-cyber-green">91%</span></span>
                                      <span>*Weights adjusted by learning loop based on past operator overrides.</span>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 9 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Awaiting flight controller approval or manual override selection.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  {/* Recommendation card */}
                                  <div className="bg-slate-900 p-4 rounded-lg border border-cyber-blue/35 text-left space-y-2">
                                    <div className="text-cyber-blue font-black uppercase text-xs tracking-wider">RECOMMENDED MANEUVER: Radial Burn</div>
                                    <div className="text-[10px] text-gray-500 uppercase font-black">AI System Confidence: <span className="text-cyber-green">91%</span></div>
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-slate-300 pt-1.5 border-t border-slate-850">
                                      <div>✓ Reduces collision risk by 98% (Pc: 1/4,500 → 1/2,100,000)</div>
                                      <div>✓ Uses only 4 kg fuel (low cost)</div>
                                      <div>✓ Keeps fuel {(fuelRemaining - 4).toFixed(1)} kg above deorbit reserve floor</div>
                                      <div>✓ Delays only 1 task (agriculture scan, low priority)</div>
                                      <div>✓ Next ground station contact maintained at 18:40 IST</div>
                                      <div>✓ Mission success score maintained at 94%</div>
                                      <div>✓ Data confidence: 91% (GREEN — reliable assessment)</div>
                                    </div>
                                  </div>

                                  {/* Operator action buttons */}
                                  <div className="space-y-3">
                                    <div className="flex gap-3">
                                      <button
                                        onClick={() => handleConfirmDecision(selectedOptionId, false)}
                                        className="flex-1 bg-cyber-green hover:bg-cyber-green/85 text-slate-950 font-black py-2.5 rounded text-xs uppercase shadow-glow-green transition-all"
                                      >
                                        {selectedOptionId === recommendedOptionId ? 'Approve Radial Burn' : 'Approve Maneuver Option'}
                                      </button>
                                    </div>

                                    <div className="flex flex-wrap gap-2 justify-between">
                                      <button
                                        onClick={() => {
                                          addToast('Maneuver Options comparison data compiled in console logger.', 'info');
                                        }}
                                        className="bg-slate-900 border border-slate-800 text-slate-300 font-bold px-3 py-1.5 rounded text-[10.5px] uppercase hover:border-slate-700 transition-all"
                                      >
                                        Compare All Options
                                      </button>
                                      <button
                                        onClick={() => {
                                          setStageStates(prev => ({ ...prev, 10: 'active' }));
                                          setExpandedPanels(prev => ({ ...prev, 10: true }));
                                          setTimeout(() => {
                                            const el = document.getElementById('stage-panel-10');
                                            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                          }, 100);
                                          addToast('Jumping to Stage 10: What-If Sandbox', 'info');
                                        }}
                                        className="bg-slate-900 border border-slate-800 text-slate-300 font-bold px-3 py-1.5 rounded text-[10.5px] uppercase hover:border-slate-700 transition-all"
                                      >
                                        Run What-If Simulation
                                      </button>
                                      <button
                                        onClick={handleTriggerOverrideFlow}
                                        className="bg-slate-900 border border-slate-805 text-slate-300 font-bold px-3 py-1.5 rounded text-[10.5px] uppercase hover:border-cyber-orange/40 transition-all"
                                      >
                                        Manual Override
                                      </button>
                                      <button
                                        onClick={handleRequestTracking}
                                        className="bg-slate-900 border border-slate-800 text-slate-300 font-bold px-3 py-1.5 rounded text-[10.5px] uppercase hover:border-slate-700 transition-all"
                                      >
                                        Request New Tracking Data
                                      </button>
                                    </div>

                                    {/* Manual Override Panel */}
                                    {showOverridePanel && (
                                      <div className="bg-slate-900 p-3.5 rounded-lg border border-cyber-orange/30 space-y-3 animate-fadeIn text-left">
                                        <span className="text-cyber-orange font-bold uppercase text-[10px] block">Operator Override Configuration</span>
                                        
                                        <div className="space-y-1.5">
                                          <span className="text-[9px] text-gray-500 uppercase font-black block">Select Override Justification Reason</span>
                                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] text-slate-300">
                                            <label className="flex items-center gap-2 cursor-pointer">
                                              <input
                                                type="radio"
                                                name="override_reason"
                                                value="Preserve fuel for upcoming high-priority task"
                                                checked={overrideReason === 'Preserve fuel for upcoming high-priority task'}
                                                onChange={(e) => setOverrideReason(e.target.value)}
                                                className="accent-cyber-orange"
                                              />
                                              Preserve fuel for upcoming high-priority task
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer">
                                              <input
                                                type="radio"
                                                name="override_reason"
                                                value="Protect specific mission observation"
                                                checked={overrideReason === 'Protect specific mission observation'}
                                                onChange={(e) => setOverrideReason(e.target.value)}
                                                className="accent-cyber-orange"
                                              />
                                              Protect specific mission observation
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer">
                                              <input
                                                type="radio"
                                                name="override_reason"
                                                value="Await updated tracking data"
                                                checked={overrideReason === 'Await updated tracking data'}
                                                onChange={(e) => setOverrideReason(e.target.value)}
                                                className="accent-cyber-orange"
                                              />
                                              Await updated tracking data
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer">
                                              <input
                                                type="radio"
                                                name="override_reason"
                                                value="Safety priority — escalate to safe mode"
                                                checked={overrideReason === 'Safety priority — escalate to safe mode'}
                                                onChange={(e) => setOverrideReason(e.target.value)}
                                                className="accent-cyber-orange"
                                              />
                                              Safety priority — escalate to safe mode
                                            </label>
                                            <label className="flex items-center gap-2 cursor-pointer">
                                              <input
                                                type="radio"
                                                name="override_reason"
                                                value="Ground station conflict"
                                                checked={overrideReason === 'Ground station conflict'}
                                                onChange={(e) => setOverrideReason(e.target.value)}
                                                className="accent-cyber-orange"
                                              />
                                              Ground station conflict
                                            </label>
                                          </div>
                                        </div>

                                        <div className="space-y-1">
                                          <span className="text-[9px] text-gray-500 uppercase font-black block">Engineering comments justification</span>
                                          <input
                                            type="text"
                                            value={overrideText}
                                            onChange={(e) => setOverrideText(e.target.value)}
                                            placeholder="Enter justification details..."
                                            className="w-full bg-slate-950 border border-slate-850 p-2 rounded text-[11px] font-mono text-slate-200 outline-none focus:border-cyber-orange"
                                          />
                                        </div>

                                        <button
                                          onClick={() => handleConfirmDecision(selectedOptionId, true)}
                                          className="w-full bg-cyber-orange hover:bg-cyber-orange/85 text-slate-950 font-black p-2 rounded text-xs uppercase transition-all"
                                        >
                                          Confirm Override &rarr; Select Alternative Option
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 10 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Allows flight controller testing and 72-hour orbit projection propagation.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="text-[10px] text-gray-500 uppercase font-black tracking-widest border-b border-slate-900 pb-1.5">What-If Simulation Sandbox</div>
                                  
                                  <div className="flex flex-wrap gap-1.5">
                                    {[
                                      'If we choose Cross-Track Burn',
                                      'If we delay the maneuver 15 minutes',
                                      'If no burn is performed',
                                      'If ImagingSat-07 maneuvers instead',
                                      'If ground station contact is missed'
                                    ].map(scen => {
                                      const isSelected = whatIfScenario === scen;
                                      return (
                                        <button
                                          key={scen}
                                          onClick={() => {
                                            setWhatIfScenario(scen);
                                            let queryScen = 'Radial';
                                            if (scen.includes('Cross-Track')) queryScen = 'Cross-Track';
                                            else if (scen.includes('delay')) queryScen = 'Delay Maneuver';
                                            else if (scen.includes('no burn')) queryScen = 'No Action';
                                            else if (scen.includes('ImagingSat')) queryScen = 'ImagingSat-07';
                                            else if (scen.includes('ground station')) queryScen = 'Ground Station Failure';
                                            handleRunWhatIfScenario(queryScen);
                                          }}
                                          className={`px-3 py-1 rounded text-[10px] font-bold uppercase transition-all ${
                                            isSelected ? 'bg-cyber-blue text-slate-950 font-black' : 'bg-slate-900 border border-slate-805 text-slate-400 hover:text-slate-200'
                                          }`}
                                        >
                                          {scen}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {whatIfData ? (
                                    <div className="bg-slate-900/40 p-3.5 rounded-lg border border-slate-850 text-left space-y-3.5 animate-fadeIn">
                                      <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
                                        <span className="text-cyber-blue font-bold uppercase text-[10.5px]">SCENARIO PROPAGATION: {whatIfScenario}</span>
                                        <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded ${
                                          whatIfData.riskLevel === 'CRITICAL' || whatIfData.riskLevel === 'HIGH' ? 'bg-cyber-red/20 text-cyber-red border border-cyber-red/30' : 'bg-cyber-green/20 text-cyber-green border border-cyber-green/30'
                                        }`}>{whatIfData.riskLevel} RISK</span>
                                      </div>

                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {/* CSS chart */}
                                        <div className="space-y-3">
                                          <span className="text-[9.5px] text-gray-500 uppercase font-black block">72-Hour Risk Timeline</span>
                                          <div className="space-y-2 font-mono text-[10.5px]">
                                            {whatIfData.riskTimeline?.map((t: any, i: number) => (
                                              <div key={i} className="flex items-center gap-3">
                                                <span className="w-10 shrink-0 text-slate-400 text-[10px] font-bold">{t.time}:</span>
                                                <div className="flex-grow h-2.5 bg-slate-950 border border-slate-850 rounded overflow-hidden relative">
                                                  <div className={`h-full ${
                                                    t.risk > 70 ? 'bg-cyber-red shadow-[0_0_8px_rgba(255,0,85,0.4)]' :
                                                    t.risk > 40 ? 'bg-cyber-orange shadow-[0_0_8px_rgba(255,153,0,0.3)]' :
                                                    'bg-cyber-green'
                                                  }`} style={{ width: `${t.risk}%` }} />
                                                </div>
                                                <span className="w-12 text-right text-slate-300 text-[10px] font-bold">{t.risk}%</span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>

                                        <div className="space-y-2 border-l border-slate-800 pl-4">
                                          <span className="text-[9.5px] text-gray-500 uppercase font-black block">Outcomes Breakdown</span>
                                          <div className="grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-400">
                                            <span>Remaining Fuel:</span><span className="font-bold text-slate-200">{whatIfData.fuelRemaining} kg</span>
                                            <span>Tasks Lost:</span><span className="font-bold text-cyber-red">{whatIfData.tasksLost}</span>
                                            <span>Mission Score:</span><span className="font-bold text-cyber-green">{whatIfData.missionScore}%</span>
                                            <span>Ground Station:</span><span className="font-bold text-slate-200">{whatIfData.groundStationImpact || 'Maintained'}</span>
                                            <span>Residual Risk:</span><span className={`font-bold ${whatIfData.riskLevel}`}>{whatIfData.riskLevel}</span>
                                            <span>Debris Gen Risk:</span><span className={`font-bold ${whatIfData.debrisGenerationRisk === 'HIGH' ? 'text-cyber-red animate-pulse' : 'text-cyber-green'}`}>{whatIfData.debrisGenerationRisk}</span>
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="bg-slate-900/20 border border-slate-900 p-4 rounded-xl text-slate-500 uppercase font-bold text-center">
                                      Select a scenario pill above to propagate 72-hour risk envelopes.
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 11 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Checks ground station bookings for schedule overlap conflict and proposes redirection.</p>
                              {status !== 'locked' && groundStationData ? (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="bg-red-950/20 border border-cyber-red/35 p-3 rounded-lg flex flex-col gap-1">
                                    <span className="text-cyber-red font-black text-[10.5px] uppercase tracking-wider animate-pulse flex items-center gap-1.5">
                                      <AlertOctagon className="w-4 h-4 text-cyber-red" />
                                      CONFLICT DETECTED
                                    </span>
                                    <div className="grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-300 mt-1.5 font-mono">
                                      <span>Original Downlink:</span><span className="text-slate-200 font-bold">{groundStationData.original_downlink}</span>
                                      <span>Post-Maneuver:</span><span className="text-slate-200 font-bold">{groundStationData.post_maneuver_downlink}</span>
                                      <span>Conflict Description:</span><span className="text-cyber-red font-bold">{groundStationData.conflict}</span>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <span className="text-[9.5px] text-gray-500 uppercase font-black block">Resolution Options</span>
                                    <div className="space-y-2 text-[10.5px]">
                                      {groundStationData.options?.map((o: any, idx: number) => (
                                        <div
                                          key={idx}
                                          className={`p-2.5 rounded border text-[11px] flex justify-between items-center ${
                                            o.status.includes('Recommended') ? 'border-cyber-blue bg-slate-900/60 font-bold text-slate-200 shadow-glow-blue/5' : 'border-slate-850 bg-slate-950/40 text-slate-400'
                                          }`}
                                        >
                                          <div>
                                            <span className="block font-bold">{o.name}</span>
                                            <span className="text-[9.5px] text-gray-500 font-sans leading-normal">Data Loss Impact: {o.loss}</span>
                                          </div>
                                          <span className={`text-[9px] font-black tracking-widest px-2 py-0.5 rounded font-mono uppercase ${
                                            o.status.includes('Recommended') ? 'bg-cyber-blue text-slate-950' : 'bg-slate-900 text-gray-500 border border-slate-800'
                                          }`}>{o.status}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>

                                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 grid grid-cols-3 gap-3 text-[11px] text-slate-400">
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Selected Resolution</span>
                                      <strong className="text-cyber-green">{groundStationData.selected?.station || 'Hyderabad Station'}</strong>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Downlink Delay</span>
                                      <strong className="text-slate-200">{groundStationData.selected?.data_delay || '+14 minutes'}</strong>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Impact Factor</span>
                                      <strong className="text-cyber-green">{groundStationData.selected?.impact || 'Negligible'}</strong>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <span className="text-[9.5px] text-gray-500 uppercase font-black block">Satellites Ground Booking Slots</span>
                                    <div className="overflow-hidden border border-slate-900 rounded-lg">
                                      <table className="w-full text-left border-collapse text-[10px]">
                                        <thead>
                                          <tr className="bg-slate-900/60 border-b border-slate-850 text-gray-500 uppercase text-[9px] font-bold">
                                            <th className="p-2">Slot Time</th>
                                            <th className="p-2">Bengaluru Station</th>
                                            <th className="p-2">Hyderabad Station</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-900/50 text-slate-400">
                                          {groundStationData.selected?.grid_allocation?.map((g: any, idx: number) => (
                                            <tr key={idx} className="hover:bg-slate-900/20">
                                              <td className="p-2 font-bold text-slate-300">{g.time}</td>
                                              <td className={`p-2 ${g.bengaluru.includes('Maneuvered') ? 'text-cyber-orange font-bold' : g.bengaluru.includes('Reserved') ? 'text-cyber-red font-bold' : ''}`}>{g.bengaluru}</td>
                                              <td className={`p-2 ${g.hyderabad.includes('Allocated') ? 'text-cyber-green font-black' : ''}`}>{g.hyderabad}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="bg-slate-900/20 border border-slate-900 p-4 rounded-xl text-slate-500 uppercase font-bold text-center">
                                  Locks Downlink Window Allocation checking automatically on burn execution triggers.
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 12 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Fires onboard thrusters and tracks real-time trajectory updates.</p>
                              {status !== 'locked' && (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                      <span className="text-[9.5px] text-gray-500 uppercase font-black block">Execution Timeline Steps</span>
                                      <div className="space-y-2 text-[10.5px] font-mono">
                                        {(() => {
                                          const stepsList = executionSteps.length > 0 ? executionSteps : [
                                            { label: 'Burn Command Transmitted', done: status === 'completed' },
                                            { label: 'Thruster Firing Confirmed', done: status === 'completed' },
                                            { label: 'Delta-V Applied: 0.08 m/s', done: status === 'completed' },
                                            { label: 'Orbit Parameters Updated', done: status === 'completed' },
                                            { label: 'Fuel Deducted: 4 kg', done: status === 'completed' },
                                            { label: 'Threat Probability Recomputed', done: status === 'completed' },
                                            { label: 'New TLE Generated', done: status === 'completed' }
                                          ];

                                          return stepsList.map((step, idx) => (
                                            <div key={idx} className="flex items-center justify-between p-2 bg-slate-900/30 rounded border border-slate-850/50">
                                              <span className="text-slate-300 font-bold">{idx + 1}. {step.label}</span>
                                              <span className={`text-[8.5px] font-black tracking-wider px-2 py-0.5 rounded font-mono uppercase ${
                                                step.done ? 'text-cyber-green bg-cyber-green/10 border border-cyber-green/20' :
                                                currentStepIndex === idx ? 'text-cyber-orange bg-cyber-orange/10 border border-cyber-orange/20 animate-pulse' :
                                                'text-gray-500 bg-slate-900 border border-slate-850'
                                              }`}>{step.done ? 'COMPLETE' : currentStepIndex === idx ? 'IN PROGRESS' : 'PENDING'}</span>
                                            </div>
                                          ));
                                        })()}
                                      </div>
                                    </div>

                                    {/* Before / After comparison card */}
                                    <div className="bg-slate-900/40 p-3.5 rounded-lg border border-slate-850 flex flex-col justify-between">
                                      <span className="text-slate-300 font-bold uppercase text-[9.5px] border-b border-slate-900 pb-1 mb-2">Before / After Burn Delta Profile</span>
                                      
                                      <div className="overflow-hidden border border-slate-800 rounded-lg">
                                        <table className="w-full border-collapse text-[10.5px] text-left">
                                          <thead>
                                            <tr className="bg-slate-900/80 border-b border-slate-800 text-gray-500 uppercase text-[9px] font-black">
                                              <th className="p-2">Metric</th>
                                              <th className="p-2">Before</th>
                                              <th className="p-2 text-cyber-green">After</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-850/50 text-slate-300">
                                            <tr>
                                              <td className="p-2 font-bold text-gray-400">Miss Distance</td>
                                              <td className="p-2 text-slate-300">{activeConj?.distance_km ? `${(activeConj.distance_km * 1000).toFixed(0)} meters` : '120 meters'}</td>
                                              <td className="p-2 text-cyber-green font-bold">3.4 km</td>
                                            </tr>
                                            <tr>
                                              <td className="p-2 font-bold text-gray-400">Collision Risk</td>
                                              <td className="p-2 text-cyber-red font-bold">HIGH</td>
                                              <td className="p-2 text-cyber-green font-bold">LOW</td>
                                            </tr>
                                            <tr>
                                              <td className="p-2 font-bold text-gray-400">Collision Pc</td>
                                              <td className="p-2 text-cyber-red font-semibold">{activeConj?.probability !== undefined ? (typeof activeConj.probability === 'number' ? `1 in ${Math.round(1 / activeConj.probability).toLocaleString()}` : activeConj.probability) : '1 in 4,500'}</td>
                                              <td className="p-2 text-cyber-green font-bold">1/2,100,000</td>
                                            </tr>
                                            <tr>
                                              <td className="p-2 font-bold text-gray-400">Remaining Fuel</td>
                                              <td className="p-2 text-slate-300">{fuelRemaining.toFixed(1)} kg</td>
                                              <td className="p-2 text-cyber-blue font-bold">{(fuelRemaining - 4).toFixed(1)} kg</td>
                                            </tr>
                                            <tr>
                                              <td className="p-2 font-bold text-gray-400">Mission Delay</td>
                                              <td className="p-2 text-gray-500">—</td>
                                              <td className="p-2 text-cyber-orange font-bold">18 min</td>
                                            </tr>
                                            <tr>
                                              <td className="p-2 font-bold text-gray-400">Threat Status</td>
                                              <td className="p-2 text-cyber-red font-black">ACTIVE</td>
                                              <td className="p-2 text-cyber-green font-black uppercase">RESOLVED</td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 13 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Re-orders observation schedules dynamically prioritizing remaining fuel.</p>
                              {status !== 'locked' && replanningData ? (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5 text-[10.5px] bg-slate-900/60 p-2.5 rounded-lg border border-slate-850">
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Fuel Remaining</span>
                                      <strong className="text-slate-200">{replanningData.inputs?.fuel_remaining || (fuelRemaining - 4).toFixed(1)} kg</strong>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Deorbit reserve</span>
                                      <strong className="text-cyber-red">{replanningData.inputs?.deorbit_reserve || 18} kg</strong>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Available Fuel</span>
                                      <strong className="text-cyber-green">{(fuelRemaining - 4 - 18).toFixed(1)} kg</strong>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Battery Level</span>
                                      <strong className="text-slate-200">{replanningData.inputs?.battery || 76}%</strong>
                                    </div>
                                    <div>
                                      <span className="text-gray-500 block text-[8px] uppercase">Active Station</span>
                                      <strong className="text-cyber-blue font-bold truncate block">{replanningData.inputs?.ground_station || 'Hyderabad 18:42 IST'}</strong>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <span className="text-[9.5px] text-gray-500 uppercase font-black block">Constraint schedule comparison</span>
                                    <div className="overflow-hidden border border-slate-900 rounded-lg">
                                      <table className="w-full text-left border-collapse text-[10.5px]">
                                        <thead>
                                          <tr className="bg-slate-900/80 border-b border-slate-850 text-gray-500 uppercase text-[9px] font-bold">
                                            <th className="p-2.5">Task</th>
                                            <th className="p-2.5">Before</th>
                                            <th className="p-2.5">After</th>
                                            <th className="p-2.5 text-right font-black">Replanned Status</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-900/50 text-slate-300 font-mono">
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2.5 font-bold text-slate-200">Flood Monitoring</td>
                                            <td className="p-2.5 text-slate-400">17:20</td>
                                            <td className="p-2.5 text-slate-200">17:20</td>
                                            <td className="p-2.5 text-right"><span className="bg-cyber-green/10 border border-cyber-green/20 text-cyber-green font-bold px-1.5 py-0.5 rounded text-[8.5px] uppercase font-mono">KEPT ✓</span></td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2.5 font-bold text-slate-200">Agriculture Scan</td>
                                            <td className="p-2.5 text-slate-400">18:10</td>
                                            <td className="p-2.5 text-cyber-orange font-bold">19:40</td>
                                            <td className="p-2.5 text-right"><span className="bg-cyber-orange/10 border border-cyber-orange/20 text-cyber-orange font-bold px-1.5 py-0.5 rounded text-[8.5px] uppercase font-mono">DELAYED</span></td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2.5 font-bold text-slate-200">Night Imaging</td>
                                            <td className="p-2.5 text-slate-400">22:00</td>
                                            <td className="p-2.5 text-cyber-red font-bold">22:00</td>
                                            <td className="p-2.5 text-right"><span className="bg-cyber-red/10 border border-cyber-red/20 text-cyber-red font-bold px-1.5 py-0.5 rounded text-[8.5px] uppercase font-mono">AT RISK</span></td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2.5 font-bold text-slate-200">Ocean Survey</td>
                                            <td className="p-2.5 text-slate-400">23:30</td>
                                            <td className="p-2.5 text-slate-500 font-bold">DROPPED</td>
                                            <td className="p-2.5 text-right"><span className="bg-red-950/35 border border-red-900/40 text-cyber-red font-black px-1.5 py-0.5 rounded text-[8.5px] uppercase font-mono">DROPPED ✗</span></td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2.5 font-bold text-slate-200">Delhi Downlink</td>
                                            <td className="p-2.5 text-slate-400">18:20</td>
                                            <td className="p-2.5 text-cyber-blue font-bold">RESCHEDULED</td>
                                            <td className="p-2.5 text-right"><span className="bg-cyber-blue/10 border border-cyber-blue/20 text-cyber-blue font-bold px-1.5 py-0.5 rounded text-[8.5px] uppercase font-mono">RESCHEDULED</span></td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2.5 font-bold text-slate-200">Bengaluru Downlink</td>
                                            <td className="p-2.5 text-slate-400">—</td>
                                            <td className="p-2.5 text-cyber-green font-bold">18:42 Hyderabad</td>
                                            <td className="p-2.5 text-right"><span className="bg-cyber-green/10 border border-cyber-green/20 text-cyber-green font-bold px-1.5 py-0.5 rounded text-[8.5px] uppercase font-mono">SUBSTITUTED</span></td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap gap-2 text-[8.5px] text-gray-500 uppercase font-black pt-1">
                                    <span>Task Priority Legend:</span>
                                    {['KEPT', 'DELAYED', 'RESCHEDULED', 'AT RISK', 'DROPPED', 'PROMOTED'].map(l => (
                                      <span key={l} className="bg-slate-900 border border-slate-850 px-1.5 py-0.5 rounded">{l}</span>
                                    ))}
                                  </div>

                                  <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-850 text-[10px] leading-normal text-slate-400 font-mono text-left">
                                    <span className="text-cyber-blue font-black uppercase text-[8.5px] block mb-1">Constraint propagation details</span>
                                    "{(fuelRemaining - 4).toFixed(1)} kg remaining → 18 kg reserve floor → {(fuelRemaining - 4 - 18).toFixed(1)} kg available → tasks ranked by priority/fuel-cost ratio → infeasible tasks dropped from bottom up."
                                  </div>
                                </div>
                              ) : (
                                <div className="bg-slate-900/20 border border-slate-900 p-4 rounded-xl text-slate-500 uppercase font-bold text-center">
                                  Triggers scheduler propagation recalculation automatically post burn.
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 14 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Recalibrates AI scoring agent weights dynamically based on flight director overrides.</p>
                              {status !== 'locked' && learningLoopData ? (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="bg-slate-900 p-4 rounded-lg border border-cyber-orange/25 text-left space-y-2">
                                    <div className="text-cyber-orange font-black uppercase text-[10.5px] tracking-wide">LEARNING EVENT AUDIT LOGGED</div>
                                    <div className="grid grid-cols-2 gap-y-1 text-[11px] text-slate-300 mt-2 font-mono">
                                      <span>AI Recommended Option:</span><span className="text-slate-100 font-bold">Cross-Track Burn</span>
                                      <span>Operator Selected Option:</span><span className="text-slate-100 font-bold">Radial Burn</span>
                                      <span>Override Justification:</span><span className="text-cyber-orange font-bold">Mission task preservation</span>
                                    </div>

                                    <div className="border-t border-slate-850 pt-2 mt-2 space-y-1 text-[10.5px]">
                                      <span className="text-gray-500 uppercase font-black text-[9px]">Outcome (Logged after 24h)</span>
                                      <div className="flex flex-wrap gap-x-4 text-slate-300 leading-normal">
                                        <span>Threat Avoided: <strong className="text-cyber-green">YES</strong></span>
                                        <span>Fuel Saved: <strong className="text-cyber-green">2.1 kg vs AI Rec</strong></span>
                                        <span>Tasks Saved: <strong className="text-cyber-green">3 tasks</strong></span>
                                        <span>Final Risk Level: <strong className="text-cyber-green">LOW</strong></span>
                                      </div>
                                    </div>

                                    <div className="border-t border-slate-850 pt-2 mt-2 space-y-1 text-[10.5px]">
                                      <span className="text-gray-500 uppercase font-black text-[9px]">Neural Agent Weight Calibration Updates</span>
                                      <div className="flex flex-wrap gap-x-4 text-slate-300 font-mono">
                                        <span>Mission-First weight: <strong className="text-cyber-green">+3%</strong></span>
                                        <span>Fuel-Conservative weight: <strong className="text-cyber-green">+1%</strong></span>
                                        <span>Risk-Averse weight: <strong className="text-cyber-red">-2%</strong></span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <span className="text-[9.5px] text-gray-500 uppercase font-black block">Recent Learning Override History</span>
                                    <div className="overflow-hidden border border-slate-900 rounded-lg">
                                      <table className="w-full border-collapse text-[10px] text-slate-400">
                                        <thead>
                                          <tr className="bg-slate-900/60 border-b border-slate-850 text-gray-500 uppercase text-[9px] font-bold">
                                            <th className="p-2">Event</th>
                                            <th className="p-2">AI Rec.</th>
                                            <th className="p-2">Operator Choice</th>
                                            <th className="p-2">Outcome</th>
                                            <th className="p-2 text-right">Weight Δ</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-900/50">
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2 font-bold text-slate-300">Conj. #47</td>
                                            <td className="p-2">Cross-Track</td>
                                            <td className="p-2 text-cyber-orange">Radial</td>
                                            <td className="p-2 text-cyber-green">✓ Avoided, −2.1kg</td>
                                            <td className="p-2 text-right text-cyber-green font-bold font-mono">Mission +3%</td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2 font-bold text-slate-300">Conj. #46</td>
                                            <td className="p-2">Along-Track</td>
                                            <td className="p-2">Along-Track</td>
                                            <td className="p-2 text-cyber-green font-semibold">✓ No override</td>
                                            <td className="p-2 text-right text-gray-500">—</td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2 font-bold text-slate-300">Conj. #45</td>
                                            <td className="p-2">Delayed</td>
                                            <td className="p-2 text-cyber-orange">Radial</td>
                                            <td className="p-2 text-cyber-green">✓ Avoided early</td>
                                            <td className="p-2 text-right text-cyber-green font-bold font-mono">Risk +2%</td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2 font-bold text-slate-300">Conj. #44</td>
                                            <td className="p-2">Radial</td>
                                            <td className="p-2 text-cyber-orange">Safe Mode</td>
                                            <td className="p-2 text-cyber-green">✓ Avoided, safe</td>
                                            <td className="p-2 text-right text-cyber-green font-bold font-mono">Safety +1%</td>
                                          </tr>
                                          <tr className="hover:bg-slate-900/20">
                                            <td className="p-2 font-bold text-slate-300">Conj. #43</td>
                                            <td className="p-2">Combined</td>
                                            <td className="p-2">Combined</td>
                                            <td className="p-2 text-cyber-green font-semibold">✓ No override</td>
                                            <td className="p-2 text-right text-gray-500">—</td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="bg-slate-900/20 border border-slate-900 p-4 rounded-xl text-slate-500 uppercase font-bold text-center">
                                  Logs weight calibrations dynamically in learning neural matrices.
                                </div>
                              )}
                            </div>
                          )}

                          {stageNum === 15 && (
                            <div className="space-y-3.5">
                              <p className="text-slate-400">Compiles completed loop summary reports and triggers spacecraft telemetry release.</p>
                              {status !== 'locked' && finalReportData ? (
                                <div className="bg-slate-950 border border-slate-900 p-4 rounded-xl space-y-4 shadow-md text-left animate-fadeIn">
                                  <div className="border border-cyber-blue/30 bg-slate-900/80 p-5 rounded-xl space-y-3.5 shadow-glow-blue/5 text-slate-200">
                                    <div className="text-center font-bold border-b border-slate-800 pb-3 mb-2 flex flex-col items-center justify-center gap-1.5">
                                      <span className="text-cyber-blue font-black tracking-widest text-sm uppercase">CORTEX LOOP CYCLE #3 — COMPLETE</span>
                                      <span className="bg-cyber-green/20 text-cyber-green font-black px-3 py-0.5 rounded text-[10.5px] uppercase tracking-wider animate-pulse border border-cyber-green/20 font-mono">
                                        THREAT RESOLVED ✓
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] font-mono leading-relaxed">
                                      <div className="space-y-1.5">
                                        <div className="flex justify-between"><span>Satellite Identity:</span><span className="text-slate-100 font-bold">{activeSatellite}</span></div>
                                        <div className="flex justify-between"><span>Threat Track Object:</span><span className="text-cyber-red font-bold">{finalReportData.threat_object || 'Debris 48291'}</span></div>
                                        <div className="flex justify-between"><span>Selected Burn Vector:</span><span className="text-slate-100 font-bold">{finalReportData.selected_maneuver || 'Radial Burn'}</span></div>
                                        <div className="flex justify-between"><span>Authority Level:</span><span className="text-slate-100 font-bold">{finalReportData.authority}</span></div>
                                        <div className="flex justify-between"><span>Collision Avoided:</span><span className="text-cyber-green font-bold">YES</span></div>
                                        <div className="flex justify-between"><span>Miss Distance achieved:</span><span className="text-cyber-green font-bold">{finalReportData.miss_distance} (was {finalReportData.was_distance})</span></div>
                                        <div className="flex justify-between"><span>Avoidance Risk Reduction:</span><span className="text-cyber-green font-bold">{finalReportData.risk_reduction}</span></div>
                                      </div>

                                      <div className="space-y-1.5 border-l border-slate-800 pl-4">
                                        <div className="flex justify-between"><span>Fuel Consumed:</span><span className="text-slate-100 font-bold">{finalReportData.fuel_consumed}</span></div>
                                        <div className="flex justify-between"><span>Fuel Remaining:</span><span className="text-slate-100 font-bold">{finalReportData.fuel_remaining}</span></div>
                                        <div className="flex justify-between"><span>Deorbit Reserve Status:</span><span className="text-cyber-green font-bold">{finalReportData.deorbit_reserve} ({finalReportData.reserve_margin})</span></div>
                                        <div className="flex justify-between"><span>Regulatory Status:</span><span className="text-cyber-green font-bold">{finalReportData.regulatory_status}</span></div>
                                        <div className="flex justify-between"><span>Tasks Completed:</span><span className="text-slate-100 font-bold">{finalReportData.tasks_completed_percent}%</span></div>
                                        <div className="flex justify-between"><span>Tasks Rescheduled:</span><span className="text-slate-100 font-bold">{finalReportData.tasks_rescheduled_count}</span></div>
                                        <div className="flex justify-between"><span>Tasks Dropped:</span><span className="text-cyber-red font-bold">{finalReportData.tasks_dropped_count} (low priority)</span></div>
                                        <div className="flex justify-between"><span>Ground Station:</span><span className="text-cyber-green font-bold">{finalReportData.ground_station_conflict_resolved}</span></div>
                                      </div>
                                    </div>

                                    <div className="border-t border-slate-800 pt-3 text-[10px] text-gray-500 uppercase font-black grid grid-cols-3 gap-2">
                                      <div>Data Freshness: <span className="text-cyber-green font-bold">{finalReportData.data_confidence}</span></div>
                                      <div>Operational Health: <span className="text-cyber-green font-bold">{finalReportData.mission_health}</span></div>
                                      <div>Overall Mission Score: <span className="text-cyber-green font-bold">{finalReportData.overall_mission_score}%</span></div>
                                    </div>
                                  </div>

                                  <div className="flex gap-3 pt-2">
                                    <button
                                      onClick={handleExportReport}
                                      className="flex-1 bg-cyber-blue hover:bg-cyber-blue/85 text-slate-950 font-black py-2.5 rounded text-xs uppercase shadow-glow-blue transition-all"
                                    >
                                      Export Report
                                    </button>
                                    <button
                                      onClick={handleStartNewCycle}
                                      className="bg-slate-900 border border-slate-800 text-slate-200 font-bold py-2.5 px-6 rounded text-xs uppercase hover:border-slate-700 transition-all"
                                    >
                                      Start New Cycle
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="bg-slate-900/20 border border-slate-900 p-4 rounded-xl text-slate-500 uppercase font-bold text-center">
                                  Loop report compiles after deorbit check, burn execution, learning logging, and schedule replanning complete.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* Collapsible About CORTEX section */}
          <div className="glass-panel border border-slate-805/85 rounded-xl p-4 mt-4 text-left">
            <details className="group" open={aboutOpen} onToggle={(e: any) => setAboutOpen(e.currentTarget.open)}>
              <summary className="list-none flex items-center justify-between cursor-pointer text-slate-100 font-bold text-xs uppercase tracking-widest select-none">
                <span>About CORTEX &mdash; Architectural Innovation Overview</span>
                <ChevronDown className="w-4 h-4 text-cyber-blue transition-transform group-open:rotate-180" />
              </summary>
              
              <div className="mt-4 space-y-3.5 text-[11px] text-slate-300 leading-relaxed font-sans border-t border-slate-800/60 pt-3">
                <p>
                  CORTEX (Cognitive Orbital Replanning &amp; Threat Execution Engine) is an autonomous collision response and mission replanning system designed for high-concurrency space operations. It integrates threat characterization, deorbit rules, multi-satellite arbitration, collaborative debate, ground-station planning, and operator feedback in a single autonomous execution loop.
                </p>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2 font-mono">
                  <div className="bg-slate-950/60 p-3.5 rounded-lg border border-slate-850 space-y-2.5">
                    <div className="text-cyber-blue font-bold uppercase text-[9.5px] border-b border-slate-900 pb-1 mb-1">Critical Architecture Gaps Resolved</div>
                    <div className="space-y-2.5 text-[10.5px]">
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 1: Siloed planning, scheduling, and CAM</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by unified 15-stage loop</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 2: No natural language interface</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by NL command interface</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 3: Unexplainable collision decisions</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by 3-agent debate engine</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 4: No joint replanning after maneuver</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by fuel-aware autonomous replanner</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 5: Fuel-blind scheduling</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by &Delta;V-aware task re-ranker</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 6: No maneuver execution transparency</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by burn-type comparison cards</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-3.5 rounded-lg border border-slate-850 space-y-2.5">
                    <div className="text-cyber-blue font-bold uppercase text-[9.5px] border-b border-slate-900 pb-1 mb-1">Operational Safety &amp; Learning Innovations</div>
                    <div className="space-y-2.5 text-[10.5px]">
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 7: No data freshness awareness</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by TLE confidence badge</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 8: No multi-satellite coordination</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by satellite arbitration engine</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 9: No regulatory/deorbit reserve logic</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by hard deorbit reserve enforcement</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 10: No operator learning loop</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by human override feedback system</span>
                      </div>
                      <div>
                        <span className="text-cyber-orange font-bold block">Gap 11: No ground station contention handling</span>
                        <span className="text-slate-400 font-sans leading-normal pl-2 block">&rarr; Closed by downlink conflict resolution</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </details>
          </div>
        </section>

        {/* RIGHT COLUMN: Pipeline Progress Sidebar & Event Feed */}
        <aside className="flex-[3] shrink-0 flex flex-col gap-4 min-h-0 overflow-hidden">
          {/* Timeline Tracker Card */}
          <div className="glass-panel border border-slate-800/80 rounded-xl p-3.5 flex flex-col min-h-0">
            <div className="border-b border-slate-850 pb-2 mb-2.5 shrink-0">
              <h4 className="text-xs font-black text-slate-100 uppercase tracking-widest flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-cyber-blue" />
                Pipeline Progress
              </h4>
            </div>

            {/* Vertical stages timeline */}
            <div className="flex-grow overflow-y-auto pr-1">
              <div className="relative border-l border-slate-800/80 pl-3 ml-2 py-0.5 space-y-3.5 text-left font-mono">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(stageNum => {
                  const status = stageStates[stageNum];
                  const isActive = activeDetailStage === stageNum;
                  return (
                    <div 
                      key={stageNum}
                      onClick={() => openStageDrawer(stageNum)}
                      className={`relative cursor-pointer transition-all duration-300 group ${
                        isActive ? 'text-cyber-orange scale-105 font-bold' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {/* Timeline status dot */}
                      <span className={`absolute -left-[20.5px] top-0.5 w-4.5 h-4.5 rounded-full border flex items-center justify-center font-bold text-[8.5px] transition-all ${
                        status === 'completed' ? 'bg-emerald-950 border-cyber-green text-cyber-green' :
                        status === 'active' ? 'bg-cyber-orange/20 border-cyber-orange text-cyber-orange animate-pulse shadow-[0_0_8px_rgba(255,153,0,0.3)]' :
                        status === 'blocked' ? 'bg-cyber-red/20 border-cyber-red text-cyber-red' :
                        'bg-slate-950 border-slate-800 text-slate-500'
                      }`}>
                        {status === 'completed' ? '✓' : stageNum}
                      </span>
                      <div className="pl-1">
                        <span className="text-[10px] block font-bold leading-tight">{getStageName(stageNum)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mission Event Feed */}
          <div className="glass-panel border border-slate-800/80 rounded-xl p-3.5 flex-grow flex flex-col min-h-0 overflow-hidden">
            <div className="border-b border-slate-850 pb-2 mb-2.5 shrink-0 flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyber-blue animate-pulse" />
              <span className="font-black text-slate-100 uppercase tracking-widest text-[10px]">Mission Event Feed</span>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 text-[9px] pr-1 flex flex-col-reverse text-left font-mono">
              {[...systemEvents].reverse().map(e => (
                <div key={e.id} className="flex gap-2 text-slate-400 animate-fadeIn">
                  <span className="text-cyber-blue shrink-0">[{e.time}]</span>
                  <span className="text-slate-300 leading-normal">{e.text}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

      </main>
    </div>
  );
};
