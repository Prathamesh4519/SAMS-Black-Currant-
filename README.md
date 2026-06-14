# S.A.M.S. - Satellite Autonomous Mission Scheduler AI

A full-stack hackathon MVP website simulating real-time Low Earth Orbit (LEO) satellite telemetry, detecting close-approach hazards, running multi-agent AI debates, executing Collision Avoidance Maneuvers (CAM), and automatically re-ranking operational task schedules using a greedy constraint solver.

---

## 🚀 Technology Stack
- **Frontend**: React, Vite, TypeScript, Tailwind CSS, Three.js, Framer Motion, Socket.io-client
- **Backend**: Node.js, Express, Socket.io, Dotenv, ESM (ES Modules)
- **Database**: Local JSON File Database (`backend/data.json`)
- **Orbital Propagation**: Keplerian Orbit Propagator & Close-Approach Scanner in JS

---

## 📽️ 7-Minute Demo Pitch Storyline
The app features an interactive **Demo Progression Stepper** at the top of the interface, guiding you or a judge through the complete scenario:

1. **Step 1: Load Initial Space State**: Inspect 6 active satellites orbiting a glowing wireframe holographic Earth and their scheduled scientific/telemetry tasks.
2. **Step 2: Orbital Conjunction Warning**: Click **Trigger Conjunction Threat** on the right side. The system simulates a critical, close-proximity trajectory intersection ($1.42\text{ km}$ approach distance, $0.84\%$ probability) between `STARLINK-32012` and the `HUBBLE SPACE TELESCOPE`.
3. **Step 3: AI Committee Debate**: Click **Engage AI Debate**. Three specialized AI agents start debating:
   - **Agent A (Fuel Conservative)**: Stresses saving delta-V fuel budgets.
   - **Agent B (Risk Averse)**: Stresses LEO safety and debris avoidance.
   - **Agent C (Mission First)**: Stresses preserving scientific schedules.
   - **Judge**: Synthesizes arguments and issues an action plan.
4. **Step 4: Sandbox Simulation Forecast**: Click **Run No-Burn Fork** in the Sandbox card. The simulator models a 72-hour propagation with no maneuvers, forecasting an **$84.8\%$ probability of a debris cascade** (releasing $4,800+$ particles).
5. **Step 5: Apply CAM & Re-rank**: Click **Execute CAM Burn**. S.A.M.S. performs a $25\text{ m/s}$ delta-V burn, updates the orbits, deducts fuel, and re-ranks the schedule. Overlapping tasks are deferred automatically.
6. **Step 6: Natural Language Flight Directives**: Type a command in the terminal prompt (e.g. `prioritize Oceanic scan` or `cancel maneuver`) to inspect the semantic parser results and re-rank priorities.

---

## ⚙️ Local Setup and Launch Instructions

### Prerequisites
- [Node.js](https://nodejs.org/) (v16.0 or higher recommended)
- `npm`

### Installation
Run the following commands in the root project directory:

```bash
# 1. Install root dependencies (concurrently)
npm install

# 2. Install all frontend & backend subfolder dependencies
npm run install-all
```

### Running Locally
To launch both the Node.js Express server and the React Vite client simultaneously, run:

```bash
npm run dev
```

- **Frontend client** will load at: [http://localhost:3000](http://localhost:3000)
- **Backend server** will load at: [http://localhost:5000](http://localhost:5000)
