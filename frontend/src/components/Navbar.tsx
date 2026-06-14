import React from 'react';
import { ShieldAlert, Activity, RotateCcw, Home, Satellite, Cpu, Camera, BarChart2, LogOut, Globe, Zap } from 'lucide-react';

interface NavbarProps {
  activePage: 'planning' | 'scheduling' | 'cortex' | 'livefeed' | 'dashboard' | 'globalintel' | 'healing' | 'debris';
  onNavigate: (page: 'home' | 'planning' | 'scheduling' | 'cortex' | 'livefeed' | 'dashboard' | 'login' | 'signup' | 'globalintel' | 'healing' | 'debris') => void;
  isConnected: boolean;
  onReset: () => void;
  user: any | null;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ activePage, onNavigate, isConnected, onReset, user, onLogout }) => {
  return (
    <header className="glass-panel border-b border-slate-800/80 sticky top-0 z-50 p-3.5 px-6 flex items-center justify-between">
      {/* Brand */}
      <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => onNavigate('home')}>
        <div className="bg-cyber-blue/10 border border-cyber-blue/40 p-1.5 rounded-lg shadow-glow-blue">
          <ShieldAlert className="w-4.5 h-4.5 text-cyber-blue animate-pulse" />
        </div>
        <div>
          <h1 className="text-sm font-black tracking-widest text-slate-100 font-mono">
            CORTEX <span className="text-xs font-light text-cyber-blue ml-1">v1.4.2</span>
          </h1>
          <p className="text-[8px] text-gray-500 font-mono tracking-tighter">INTELLIGENT FLIGHT CONTROL</p>
        </div>
      </div>

      {/* Pages Navigation tabs */}
      <nav className="flex items-center gap-1 bg-slate-900/60 p-1 rounded-lg border border-slate-850">
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 text-gray-400 hover:text-slate-200 hover:bg-slate-800/50"
        >
          <Home className="w-3 h-3" />
          <span className="hidden md:inline">Home</span>
        </button>
        <button
          onClick={() => onNavigate('planning')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'planning'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Satellite className="w-3 h-3" />
          <span className="hidden md:inline">Mission Planner &amp; Scheduler</span>
        </button>

        <button
          onClick={() => onNavigate('cortex')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'cortex'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Cpu className="w-3 h-3" />
          <span className="hidden md:inline">Cortex</span>
        </button>
        <button
          onClick={() => onNavigate('healing')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'healing'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Activity className="w-3 h-3" />
          <span className="hidden md:inline">Mission Healing</span>
        </button>
        <button
          onClick={() => onNavigate('livefeed')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'livefeed'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Camera className="w-3 h-3" />
          <span className="hidden md:inline">Live Feed</span>
        </button>
        <button
          onClick={() => onNavigate('globalintel')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'globalintel'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Globe className="w-3 h-3" />
          <span className="hidden md:inline">Global Intel</span>
        </button>
        <button
          onClick={() => onNavigate('debris')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'debris'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Zap className="w-3 h-3" />
          <span className="hidden md:inline">Debris Intel</span>
        </button>
        <button
          onClick={() => onNavigate('dashboard')}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-[9px] uppercase font-mono tracking-wider transition-all duration-300 ${
            activePage === 'dashboard'
              ? 'bg-cyber-blue text-slate-950 font-bold shadow-glow-blue'
              : 'text-gray-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <BarChart2 className="w-3 h-3" />
          <span className="hidden md:inline">Dashboard</span>
        </button>
      </nav>

      {/* Diagnostics / Controls & User profiles */}
      <div className="flex items-center gap-3.5 text-[9px] font-mono">
        <div className="hidden lg:flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-cyber-blue animate-pulse" />
          <span className="text-gray-500">PROPAGATOR:</span>
          <span className="text-cyber-green font-bold">ONLINE</span>
        </div>

        <div className="flex items-center gap-1.5 border-r border-slate-800 pr-3">
          <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-cyber-green shadow-glow-green' : 'bg-cyber-red animate-ping'}`} />
          <span className="text-gray-500">LINK:</span>
          <span className="text-slate-200">{isConnected ? 'ONLINE' : 'STANDBY'}</span>
        </div>

        {user ? (
          /* User details & logout button */
          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-slate-200 font-bold block">{user.name}</span>
              <span className="text-gray-500 text-[8px] uppercase tracking-wider">{user.organization}</span>
            </div>
            <button
              onClick={onLogout}
              className="p-1.5 bg-slate-900 border border-slate-800 hover:border-cyber-red/50 text-gray-500 hover:text-cyber-red rounded transition-all duration-300"
              title="Logout Link Connection"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => onNavigate('login')}
            className="bg-cyber-blue/15 hover:bg-cyber-blue/25 border border-cyber-blue/40 text-cyber-blue p-1.5 px-3.5 rounded font-bold uppercase tracking-wider transition-all duration-300 shadow-glow-blue"
          >
            SIGN IN
          </button>
        )}

        <button
          onClick={onReset}
          className="hidden sm:flex items-center gap-0.5 bg-slate-900 border border-slate-800 hover:border-slate-700 p-1.5 px-2 rounded hover:bg-slate-850 transition-all duration-300 text-gray-500"
          title="Reset Constellation State"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>
    </header>
  );
};
