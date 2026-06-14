# S.A.M.S. - Satellite Autonomous Mission Scheduler AI

A full-stack hackathon MVP website simulating real-time Low Earth Orbit (LEO) satellite telemetry, detecting close-approach hazards, running multi-agent AI debates, executing Collision Avoidance Maneuvers (CAM), and automatically re-ranking operational task schedules using a greedy constraint solver.

---

## 🚀 Technology Stack
- **Frontend**: React, Vite, TypeScript, Tailwind CSS, Three.js, Framer Motion, Socket.io-client
- **Backend**: Node.js, Express, Socket.io, Dotenv, ESM (ES Modules)
- **Database**: Local JSON File Database (`backend/data.json`)
- **Orbital Propagation**: Keplerian Orbit Propagator & Close-Approach Scanner in JS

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
