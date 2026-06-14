import { useState, useEffect } from 'react';
import io from 'socket.io-client';
import { LandingPage } from './components/LandingPage.tsx';
import { PlanningModule } from './components/PlanningModule.tsx';
import { SchedulingModule } from './components/SchedulingModule.tsx';


import { CortexModule } from './components/CortexModule.tsx';
import { LiveFeedModule } from './components/LiveFeedModule.tsx';
import { DashboardModule } from './components/DashboardModule.tsx';
import { Login } from './components/Login.tsx';
import { Signup } from './components/Signup.tsx';
import { Navbar } from './components/Navbar.tsx';
import { GlobalIntelModule } from './components/GlobalIntelModule.tsx';
import { AnimatePresence, motion } from 'framer-motion';
import { CortexThreatResponseCenter } from './components/CortexThreatResponseCenter.tsx';
import { MissionHealingModule } from './components/MissionHealingModule.tsx';
import { SpaceDebrisIntelModule } from './components/SpaceDebrisIntelModule.tsx';

// Connect Socket.io
const socket = io('http://localhost:5000');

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

interface Task {
  id: string;
  satellite_id: string;
  task_name: string;
  window_start: number;
  window_end: number;
  priority: number;
  fuel_cost: number;
  status: string;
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

function App() {
  const [activePage, setActivePage] = useState<'home' | 'planning' | 'scheduling' | 'cortex' | 'livefeed' | 'dashboard' | 'login' | 'signup' | 'globalintel' | 'threatcenter' | 'healing' | 'debris'>('home');
  const [satellites, setSatellites] = useState<Satellite[]>([]);
  const [orbits, setOrbits] = useState<Record<string, [number, number, number][]>>({});
  const [conjunctions, setConjunctions] = useState<Conjunction[]>([]);
  const activeConj = conjunctions.find(c => c.status === 'active') || null;
  const [tasks, setTasks] = useState<Task[]>([]);
  
  const [activeDebate, setActiveDebate] = useState<Debate | null>(null);
  const [whatIfResult, setWhatIfResult] = useState<any | null>(null);

  // States
  const [isDebating, setIsDebating] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [demoStep, setDemoStep] = useState(1);
  const [autoStartSimulation, setAutoStartSimulation] = useState(false);

  // Authentication states
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<any | null>(null);

  // Shared CORTEX simulation states
  const [sharedCortexStatus, setSharedCortexStatus] = useState<'STANDBY' | 'ACTIVE' | 'EXECUTING' | 'REPLANNING'>('STANDBY');
  const [sharedActiveConj, setSharedActiveConj] = useState<any>(null);
  const [sharedFuelRemaining, setSharedFuelRemaining] = useState<number>(44);
  const [sharedSelectedOptionId, setSharedSelectedOptionId] = useState<string>('OP-B');
  const [sharedManeuverCompleted, setSharedManeuverCompleted] = useState<boolean>(false);
  const [sharedStageStates, setSharedStageStates] = useState<Record<number, 'locked' | 'active' | 'completed' | 'blocked'>>({
    1: 'locked', 2: 'locked', 3: 'locked', 4: 'locked', 5: 'locked',
    6: 'locked', 7: 'locked', 8: 'locked', 9: 'locked', 10: 'locked',
    11: 'locked', 12: 'locked', 13: 'locked', 14: 'locked', 15: 'locked'
  });
  const [sharedExpandedPanels, setSharedExpandedPanels] = useState<Record<number, boolean>>({});
  const [sharedActiveDetailStage, setSharedActiveDetailStage] = useState<number>(1);
  const [sharedIsThreatActive, setSharedIsThreatActive] = useState<boolean>(false);
  const [sharedCycleState, setSharedCycleState] = useState<'NORMAL' | 'DETECTION' | 'ANALYSIS' | 'DEBATE' | 'SANDBOX' | 'EXECUTION' | 'RESOLUTION' | 'REPLANNING' | 'APPROVAL' | 'READINESS'>('NORMAL');

  // Synchronize backend conjunction status to shared active conjunction
  useEffect(() => {
    if (activeConj) {
      setSharedActiveConj(activeConj);
      setSharedIsThreatActive(true);
    } else {
      setSharedActiveConj(null);
      setSharedIsThreatActive(false);
    }
  }, [activeConj]);

  // Synchronize stage list states and cycle states bidirectionally
  useEffect(() => {
    if (!sharedActiveConj) {
      setSharedIsThreatActive(false);
      setSharedCycleState('NORMAL');
      return;
    }
    setSharedIsThreatActive(true);

    let activeStage = 1;
    for (let i = 15; i >= 1; i--) {
      if (sharedStageStates[i] === 'active' || sharedStageStates[i] === 'completed') {
        activeStage = i;
        break;
      }
    }

    if (activeStage === 1) {
      setSharedCycleState('DETECTION');
    } else if (activeStage >= 2 && activeStage <= 5) {
      setSharedCycleState('ANALYSIS');
    } else if (activeStage >= 6 && activeStage <= 7) {
      setSharedCycleState('DEBATE');
    } else if (activeStage >= 8 && activeStage <= 10) {
      setSharedCycleState('SANDBOX');
    } else if (activeStage >= 11 && activeStage <= 12) {
      setSharedCycleState('EXECUTION');
    } else if (activeStage === 13) {
      setSharedCycleState('RESOLUTION');
    } else if (activeStage === 14) {
      setSharedCycleState('REPLANNING');
    } else if (activeStage === 15) {
      setSharedCycleState('READINESS');
    }
  }, [sharedStageStates, sharedActiveConj]);

  useEffect(() => {
    if (sharedCycleState === 'NORMAL') {
      if (!sharedActiveConj) {
        // Reset stage states to locked when no threat
        const lockedStates: Record<number, 'locked' | 'active' | 'completed' | 'blocked'> = {};
        for (let i = 1; i <= 15; i++) {
          lockedStates[i] = 'locked';
        }
        setSharedStageStates(lockedStates);
      }
      return;
    }

    let activeStage = 1;
    for (let i = 15; i >= 1; i--) {
      if (sharedStageStates[i] === 'active' || sharedStageStates[i] === 'completed') {
        activeStage = i;
        break;
      }
    }

    const targetStates = { ...sharedStageStates };
    let changed = false;

    if (sharedCycleState === 'DETECTION') {
      if (activeStage !== 1) {
        targetStates[1] = 'active';
        for (let i = 2; i <= 15; i++) targetStates[i] = 'locked';
        changed = true;
      }
    } else if (sharedCycleState === 'ANALYSIS') {
      if (activeStage < 2) {
        targetStates[1] = 'completed';
        targetStates[2] = 'active';
        changed = true;
      }
    } else if (sharedCycleState === 'DEBATE') {
      if (activeStage < 6) {
        for (let i = 1; i <= 5; i++) targetStates[i] = 'completed';
        targetStates[6] = 'active';
        changed = true;
      }
    } else if (sharedCycleState === 'SANDBOX') {
      if (activeStage < 8) {
        for (let i = 1; i <= 7; i++) targetStates[i] = 'completed';
        targetStates[8] = 'active';
        changed = true;
      }
    } else if (sharedCycleState === 'EXECUTION') {
      if (activeStage < 11) {
        for (let i = 1; i <= 10; i++) targetStates[i] = 'completed';
        targetStates[11] = 'active';
        changed = true;
      }
    } else if (sharedCycleState === 'RESOLUTION') {
      if (activeStage < 13) {
        for (let i = 1; i <= 12; i++) targetStates[i] = 'completed';
        targetStates[13] = 'active';
        changed = true;
      }
    } else if (sharedCycleState === 'REPLANNING') {
      if (activeStage < 14) {
        for (let i = 1; i <= 13; i++) targetStates[i] = 'completed';
        targetStates[14] = 'active';
        changed = true;
      }
    } else if (sharedCycleState === 'READINESS') {
      if (activeStage < 15) {
        for (let i = 1; i <= 14; i++) targetStates[i] = 'completed';
        targetStates[15] = 'active';
        changed = true;
      }
    }

    if (changed) {
      setSharedStageStates(targetStates);
    }
  }, [sharedCycleState]);

  // Fetch initial REST data
  const loadInitialData = async () => {
    try {
      const satRes = await fetch('/api/satellites');
      const satData = await satRes.json();
      setSatellites(satData);

      const orbitRes = await fetch('/api/orbits');
      const orbitData = await orbitRes.json();
      setOrbits(orbitData);

      const conjRes = await fetch('/api/conjunctions');
      const conjData = await conjRes.json();
      setConjunctions(conjData);

      const taskRes = await fetch('/api/tasks');
      const taskData = await taskRes.json();
      setTasks(taskData);
    } catch (err) {
      console.error("Error loading initial data:", err);
    }
  };

  useEffect(() => {
    // Load stored token
    const storedToken = localStorage.getItem('cortex_token');
    const storedUser = localStorage.getItem('cortex_user');
    if (storedToken && storedUser) {
      setToken(storedToken);
      setCurrentUser(JSON.parse(storedUser));
    }

    loadInitialData();

    // Socket events
    socket.on('connect', () => {
      setIsConnected(true);
      console.log('Socket.io connected to server');
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('orbit_update', (data: { satellites: Satellite[] }) => {
      setSatellites(prev => {
        const satMap = new Map(data.satellites.map(s => [s.id, s]));
        return prev.map(s => {
          const updated = satMap.get(s.id);
          return updated ? { ...s, current_position: updated.current_position } : s;
        });
      });
    });

    socket.on('conjunction_alert', (newConj: Conjunction) => {
      setConjunctions(prev => {
        const filtered = prev.filter(c => c.id !== newConj.id);
        return [...filtered, newConj];
      });
      setSatellites(prev => prev.map(s => {
        if (s.id === newConj.satellite_a || s.id === newConj.satellite_b) {
          return { ...s, risk_status: newConj.status === 'mitigated' ? 'safe' : 'critical' };
        }
        return s;
      }));
      if (newConj.status === 'active') {
        setDemoStep(2);
      }
    });

    socket.on('debate_started', () => {
      setIsDebating(true);
      setActiveDebate(null);
    });

    socket.on('debate_result', (debate: Debate) => {
      setActiveDebate(debate);
      setIsDebating(false);
      setDemoStep(3);
    });

    socket.on('fuel_remaining', (data: { satellite_id: string; fuel_budget: number }) => {
      setSatellites(prev => prev.map(s => {
        if (s.id === data.satellite_id) {
          return { ...s, fuel_budget: data.fuel_budget };
        }
        return s;
      }));
    });

    socket.on('schedule_updated', (updatedTasks: Task[]) => {
      setTasks(updatedTasks);
    });

    socket.on('what_if_result', (simResult: any) => {
      setWhatIfResult(simResult);
      setIsSimulating(false);
      setDemoStep(4);
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('orbit_update');
      socket.off('conjunction_alert');
      socket.off('debate_started');
      socket.off('debate_result');
      socket.off('fuel_remaining');
      socket.off('schedule_updated');
      socket.off('what_if_result');
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      let page: 'home' | 'planning' | 'scheduling' | 'cortex' | 'livefeed' | 'dashboard' | 'login' | 'signup' | 'globalintel' | 'threatcenter' | 'healing' | 'debris' = 'home';
      if (path === '/cortex') page = 'cortex';
      else if (path === '/planning') page = 'planning';
      else if (path === '/scheduling') page = 'scheduling';
      else if (path === '/satellite-feed') page = 'threatcenter';
      else if (path === '/mission-healing') page = 'healing';
      
      
      else if (path === '/livefeed') page = 'livefeed';
      else if (path === '/globalintel') page = 'globalintel';
      else if (path === '/dashboard') page = 'dashboard';
      else if (path === '/login') page = 'login';
      else if (path === '/signup') page = 'signup';
      else if (path === '/debris') page = 'debris';

      const storedToken = localStorage.getItem('cortex_token');
      if (!storedToken && page !== 'home' && page !== 'login' && page !== 'signup') {
        setActivePage('login');
        window.history.replaceState(null, '', '/login');
      } else {
        setActivePage(page);
      }
    };

    window.addEventListener('popstate', handlePopState);
    handlePopState(); // set page based on initial URL
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // API Mutating Actions (includes Authorization token header if authenticated)
  const handleAddSatellite = async (sat: Omit<Satellite, 'risk_status'>) => {
    const res = await fetch('/api/satellites', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify(sat)
    });
    const newSat = await res.json();
    setSatellites(prev => {
      const idx = prev.findIndex(s => s.id === newSat.id);
      if (idx > -1) {
        const copy = [...prev];
        copy[idx] = newSat;
        return copy;
      }
      return [...prev, newSat];
    });

    // Refresh orbit paths
    const orbitRes = await fetch('/api/orbits');
    const orbitData = await orbitRes.json();
    setOrbits(orbitData);
  };

  const handleDeleteSatellite = async (id: string) => {
    await fetch(`/api/satellites/${id}`, {
      method: 'DELETE',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    setSatellites(prev => prev.filter(s => s.id !== id));
    setTasks(prev => prev.filter(t => t.satellite_id !== id));

    // Refresh orbit paths
    const orbitRes = await fetch('/api/orbits');
    const orbitData = await orbitRes.json();
    setOrbits(orbitData);
  };

  const handleAddTask = async (task: Omit<Task, 'id' | 'status'>) => {
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify(task)
    });
    const newTask = await res.json();
    setTasks(prev => {
      const idx = prev.findIndex(t => t.id === newTask.id);
      if (idx > -1) {
        const copy = [...prev];
        copy[idx] = newTask;
        return copy;
      }
      return [...prev, newTask];
    });
  };

  const handleDeleteTask = async (id: string) => {
    await fetch(`/api/tasks/${id}`, {
      method: 'DELETE',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    setTasks(prev => prev.filter(t => t.id !== id));
  };

  const handleRerankTasks = async () => {
    const res = await fetch('/api/tasks/rerank', {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    const updated = await res.json();
    setTasks(updated);
  };

  const handleTriggerConjunction = async () => {
    const res = await fetch('/api/conjunction/trigger-demo', { method: 'POST' });
    const newConj = await res.json();
    setConjunctions(prev => [...prev, newConj]);
  };

  const handleRunDebate = async (conjunctionId: string) => {
    setIsDebating(true);
    await fetch('/api/agents/debate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conjunction_id: conjunctionId })
    });
  };

  const handleExecuteCAM = async (satelliteId: string, conjunctionId: string) => {
    await fetch('/api/cam/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ satellite_id: satelliteId, conjunction_id: conjunctionId })
    });
    setWhatIfResult(null);
    setDemoStep(5);
  };

  const handleRunWhatIf = async (scenario: string) => {
    const activeConj = conjunctions.find(c => c.status === 'active');
    if (!activeConj) return;

    setIsSimulating(true);
    await fetch('/api/what-if', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario_name: scenario, conjunction_id: activeConj.id })
    });
  };

  const handleSendCommand = async (cmdText: string) => {
    const res = await fetch('/api/nl-command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: cmdText })
    });
    const data = await res.json();
    if (data.success && demoStep === 5) {
      setDemoStep(6);
    }
    return data;
  };

  const handleResetDemo = async () => {
    await fetch('/api/demo/reset', { method: 'POST' });
    setActiveDebate(null);
    setWhatIfResult(null);
    setDemoStep(1);

    // Reset shared states
    setSharedCortexStatus('STANDBY');
    setSharedActiveConj(null);
    setSharedFuelRemaining(44);
    setSharedSelectedOptionId('OP-B');
    setSharedManeuverCompleted(false);
    const initialStages: Record<number, 'locked' | 'active' | 'completed' | 'blocked'> = {};
    for (let i = 1; i <= 15; i++) {
      initialStages[i] = 'locked';
    }
    setSharedStageStates(initialStages);
    setSharedExpandedPanels({});
    setSharedActiveDetailStage(1);
    setSharedIsThreatActive(false);
    setSharedCycleState('NORMAL');

    await loadInitialData();
  };

  const handleLogout = () => {
    localStorage.removeItem('cortex_token');
    localStorage.removeItem('cortex_user');
    setToken(null);
    setCurrentUser(null);
    setActivePage('home');
  };

  // Navigations route guards
  const handlePageNavigate = (page: 'home' | 'planning' | 'scheduling' | 'cortex' | 'livefeed' | 'dashboard' | 'login' | 'signup' | 'globalintel' | 'threatcenter' | 'healing' | 'debris') => {
    let path = '/';
    if (page === 'cortex') path = '/cortex';
    else if (page === 'planning') path = '/planning';
    else if (page === 'scheduling') path = '/scheduling';
    else if (page === 'threatcenter') path = '/satellite-feed';
    else if (page === 'healing') path = '/mission-healing';
    
    
    else if (page === 'livefeed') path = '/livefeed';
    else if (page === 'globalintel') path = '/globalintel';
    else if (page === 'dashboard') path = '/dashboard';
    else if (page === 'login') path = '/login';
    else if (page === 'signup') path = '/signup';
    else if (page === 'debris') path = '/debris';
    
    window.history.pushState(null, '', path);

    if (!token && page !== 'home' && page !== 'login' && page !== 'signup') {
      setActivePage('login');
    } else {
      setActivePage(page);
    }
  };

  return (
    <div className="relative min-h-screen bg-space-950 text-gray-100 overflow-x-hidden">
      <AnimatePresence mode="wait">
        {activePage === 'home' ? (
          <motion.div
            key="home"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
          >
            <LandingPage onNavigate={handlePageNavigate} />
          </motion.div>
        ) : activePage === 'login' ? (
          <motion.div
            key="login"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <Login
              onLoginSuccess={(t, u) => {
                setToken(t);
                setCurrentUser(u);
                setActivePage('dashboard');
              }}
              onNavigateToSignup={() => setActivePage('signup')}
              onNavigateHome={() => setActivePage('home')}
            />
          </motion.div>
        ) : activePage === 'signup' ? (
          <motion.div
            key="signup"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <Signup
              onSignupSuccess={(t, u) => {
                setToken(t);
                setCurrentUser(u);
                setActivePage('dashboard');
              }}
              onNavigateToLogin={() => setActivePage('login')}
              onNavigateHome={() => setActivePage('home')}
            />
          </motion.div>
        ) : (
          <motion.div
            key="module-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.4 }}
            className="flex flex-col min-h-screen"
          >
            {/* Common Navigation Bar */}
            <Navbar
              activePage={activePage as any}
              onNavigate={handlePageNavigate}
              isConnected={isConnected}
              onReset={handleResetDemo}
              user={currentUser}
              onLogout={handleLogout}
            />

            {/* Floating operational page views */}
            <div className="flex-1 flex flex-col">
              {activePage === 'planning' && (
                <PlanningModule
                  satellites={satellites}
                  orbits={orbits}
                  activeConjunction={activeConj}
                  onAddSatellite={handleAddSatellite}
                  onDeleteSatellite={handleDeleteSatellite}
                />
              )}

              {activePage === 'scheduling' && (
                <SchedulingModule
                  tasks={tasks}
                  satellites={satellites}
                  onAddTask={handleAddTask}
                  onDeleteTask={handleDeleteTask}
                  onRerankTasks={handleRerankTasks}
                />
              )}

              {activePage === 'cortex' && (
                <CortexModule
                  conjunctions={conjunctions}
                  satellites={satellites}
                  activeDebate={activeDebate}
                  isDebating={isDebating}
                  whatIfResult={whatIfResult}
                  isSimulating={isSimulating}
                  onTriggerConjunction={handleTriggerConjunction}
                  onRunDebate={handleRunDebate}
                  onExecuteCAM={handleExecuteCAM}
                  onRunWhatIf={handleRunWhatIf}
                  onSendCommand={handleSendCommand}
                  demoStep={demoStep}
                  onNavigate={handlePageNavigate}
                  sharedCortexStatus={sharedCortexStatus}
                  setSharedCortexStatus={setSharedCortexStatus}
                  sharedActiveConj={sharedActiveConj}
                  setSharedActiveConj={setSharedActiveConj}
                  sharedFuelRemaining={sharedFuelRemaining}
                  setSharedFuelRemaining={setSharedFuelRemaining}
                  sharedSelectedOptionId={sharedSelectedOptionId}
                  setSharedSelectedOptionId={setSharedSelectedOptionId}
                  sharedManeuverCompleted={sharedManeuverCompleted}
                  setSharedManeuverCompleted={setSharedManeuverCompleted}
                  sharedStageStates={sharedStageStates}
                  setSharedStageStates={setSharedStageStates}
                  sharedExpandedPanels={sharedExpandedPanels}
                  setSharedExpandedPanels={setSharedExpandedPanels}
                  sharedActiveDetailStage={sharedActiveDetailStage}
                  setSharedActiveDetailStage={setSharedActiveDetailStage}
                  autoStartSimulation={autoStartSimulation}
                  onSimulationStarted={() => setAutoStartSimulation(false)}
                />
              )}

              {/* CortexThreatResponseCenter */}
              <div
                className="flex-1 flex flex-col"
                style={{ display: activePage === 'threatcenter' ? 'flex' : 'none' }}
              >
                <CortexThreatResponseCenter
                  onClose={() => handlePageNavigate('cortex')}
                  satelliteData={satellites.find((s: any) => s.satelliteId === (sharedActiveConj?.satellite_id || 'sat-5')) || satellites[0]}
                  conjunctionData={activeConj}
                  onUpdateScheduleInParent={(updatedTasks) => setTasks(updatedTasks)}
                  onUpdateFuelInParent={(updatedFuel: number, satId?: string) => {
                    const targetId = satId || sharedActiveConj?.satellite_id || 'sat-5';
                    setSatellites(prev => prev.map(s => {
                      if (s.id === targetId) {
                        return { ...s, fuel_budget: updatedFuel };
                      }
                      return s;
                    }));
                  }}
                  onUpdateStatusInParent={() => {}}
                  sharedIsThreatActive={sharedIsThreatActive}
                  setSharedIsThreatActive={setSharedIsThreatActive}
                  sharedCycleState={sharedCycleState}
                  setSharedCycleState={setSharedCycleState}
                  sharedFuelRemaining={sharedFuelRemaining}
                  setSharedFuelRemaining={setSharedFuelRemaining}
                  sharedSelectedOptionId={sharedSelectedOptionId}
                  setSharedSelectedOptionId={setSharedSelectedOptionId}
                  sharedManeuverCompleted={sharedManeuverCompleted}
                  setSharedManeuverCompleted={setSharedManeuverCompleted}
                  sharedActiveDetailStage={sharedActiveDetailStage}
                  setSharedActiveDetailStage={setSharedActiveDetailStage}
                  sharedActiveConj={sharedActiveConj}
                  setSharedActiveConj={setSharedActiveConj}
                  isVisible={activePage === 'threatcenter'}
                />
              </div>

              {/* MissionHealingModule */}
              <div
                className="flex-1 flex flex-col"
                style={{ display: activePage === 'healing' ? 'flex' : 'none' }}
              >
                <MissionHealingModule
                  activeConjunction={sharedActiveConj}
                  satellites={satellites}
                  sharedCycleState={sharedCycleState}
                  sharedCortexStatus={sharedCortexStatus}
                  sharedManeuverCompleted={sharedManeuverCompleted}
                  sharedFuelRemaining={sharedFuelRemaining}
                  sharedSelectedOptionId={sharedSelectedOptionId}
                  onNavigate={handlePageNavigate}
                  isVisible={activePage === 'healing'}
                />
              </div>

              {activePage === 'livefeed' && (
                <LiveFeedModule token={token} />
              )}

              {activePage === 'globalintel' && (
                <GlobalIntelModule token={token} />
              )}

              {activePage === 'dashboard' && (
                <DashboardModule />
              )}

              {activePage === 'debris' && (
                <SpaceDebrisIntelModule
                  satellites={satellites}
                  onThreatDetected={(threatData) => {
                    // Update shared conjunction data
                    setSharedActiveConj(threatData.conjunction);
                    setSharedIsThreatActive(true);
                    setSharedCortexStatus('STANDBY'); // Keep standby to show the pending threat vector card at the top

                    // Reset Cortex stages to locked
                    const lockedStates: Record<number, 'locked' | 'active' | 'completed' | 'blocked'> = {};
                    for (let i = 1; i <= 15; i++) {
                      lockedStates[i] = 'locked';
                    }
                    setSharedStageStates(lockedStates);

                    // Auto-start simulation in CortexModule
                    setAutoStartSimulation(true);

                    // Navigate to cortex page
                    handlePageNavigate('cortex');
                  }}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
