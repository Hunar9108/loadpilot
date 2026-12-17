# ⚡ LoadPilot: High-Performance Layer-7 MVC Load Balancer (React + Node.js + MongoDB)

> Layer-7 HTTP Reverse Proxy built with **Node.js Native HTTP Streams** on the data plane, **React 19 + Vite** on the dashboard UI, and **MongoDB (Mongoose)** for asynchronous telemetry persistence—organized in a clean **MVC** architecture.

---

## 🌟 Key Features

- **Layer-7 HTTP Reverse Proxy**: Streams request and response chunks without buffering entire payloads in memory ($O(1)$ memory complexity).
- **Crash Prevention & Fault Tolerance**:
  - **Token Bucket Rate Limiter**: Absorbs sudden traffic surges and DDoS bursts.
  - **Circuit Breaker State Machine**: Automatically isolates failing backend nodes (`CLOSED` ➔ `OPEN` ➔ `HALF-OPEN`) to prevent cascading failure.
  - **Active & Passive Health Checks**: Periodic HTTP `/health` probes combined with runtime connection error detection.
  - **Automatic Failover Retries**: Seamlessly reroutes requests if a chosen backend crashes mid-flight.
- **5 Dynamic Balancing Algorithms**:
  1. **Round Robin**: Sequential circular distribution ($O(1)$).
  2. **Smooth Weighted Round Robin**: Nginx-grade smooth interleaving based on server capacity.
  3. **Least Connections**: Dispatches to the node with the lowest active concurrent requests.
  4. **IP Hash**: Deterministic hashing for session stickiness.
  5. **Latency-Based (EWMA)**: Routes to nodes with the lowest moving-average response time.
- **Real-Time Telemetry & Chaos Dashboard**: Live Server-Sent Events (SSE) web UI with one-click chaos controls (Crash Server, Inject Latency, Spike Traffic).

---

## 🏗️ MVC Architecture

```text
LoadPilot/
├── 📂 frontend/                      # VIEW LAYER (React + Vite SPA)
│   ├── index.html                    # Root HTML entry
│   ├── vite.config.js                # Dev proxy (:5173 -> :8080) & build output
│   └── 📂 src/
│       ├── App.jsx                   # SSE telemetry state & action handlers
│       ├── index.css                 # LoadPilot dashboard styling
│       └── 📂 components/            # Navbar, ChaosBanner, MetricsGrid, BackendPool, TelemetryLogs, Footer
│
├── 📂 backend/                       # MVC BACKEND & DISTRIBUTED SYSTEM
│   ├── 📂 models/                    # [M] MODEL LAYER (State, Data & MongoDB Schemas)
│   │   ├── backendPool.js            # Cluster nodes state & connection tracking
│   │   ├── circuitBreaker.js         # Circuit breaker state machine
│   │   ├── rateLimiter.js            # Token bucket quota model
│   │   ├── metricsModel.js           # Real-time telemetry + async MongoDB sync
│   │   ├── requestLogModel.js        # Mongoose RequestLog schema (request_logs)
│   │   └── clusterStatsModel.js      # Mongoose ClusterStats schema (cluster_stats)
│   │
│   ├── 📂 views/                     # [V] VIEW LAYER (Telemetry & Admin UI)
│   │   └── 📂 public/                # Real-time cluster dashboard (SSE UI)
│   │
│   ├── 📂 controllers/               # [C] CONTROLLER LAYER (Request Orchestration)
│   │   ├── proxyController.js        # Reverse proxy dispatcher & retry failovers
│   │   ├── dashboardController.js    # API routes & Server-Sent Events controller
│   │   └── healthController.js       # Periodic health checker controller
│   │
│   ├── 📂 services/                  # SERVICES & ALGORITHMS
│   │   └── 📂 algorithms/            # Round Robin, WRR, Least Conns, IP Hash, Latency
│   │
│   ├── 📂 simulation/                # MOCK CLUSTERS & TRAFFIC STRESS
│   │   ├── mockServers.js            # 4 mock backend microservices (ports 3001..3004)
│   │   └── trafficGenerator.js       # Stress testing engine
│   │
│   ├── 📂 config/
│   │   ├── config.js                 # Central configuration
│   │   └── db.js                     # MongoDB (Mongoose) connection & status helper
│   └── server.js                     # Backend application entry point
│
└── 📂 tests/                         # TEST SUITE
    └── loadBalancer.test.js          # Unit tests
```

---

## 🚀 Getting Started

### 1. Run Unit Tests
```bash
npm test
```

### 2. Start the LoadPilot Backend & Dashboard
```bash
npm start
```
- **Reverse Proxy**: `http://localhost:8000`
- **Live Monitoring Dashboard**: `http://localhost:8080`
- **Backend Microservices**: ports `3001`, `3002`, `3003`, `3004`

### 3. Start React Dev Server (Optional Hot Reload)
```bash
npm run frontend
```
- **React Vite Dev UI**: `http://localhost:5173`
- **Build React into `backend/views/public`**: `npm run build`

### 4. Run Simulated Stress Tests
```bash
npm run load-test
```

