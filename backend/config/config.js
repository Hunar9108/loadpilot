export const config = {
  // Load Balancer listening port
  port: parseInt(process.env.PORT || '8000', 10),

  // Web Dashboard & Admin Telemetry port
  dashboardPort: parseInt(process.env.DASHBOARD_PORT || '8080', 10),

  // MongoDB persistence settings (optional fallback to RAM if offline)
  mongodb: {
    enabled: process.env.USE_MONGODB !== 'false',
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/loadpilot',
    dbName: 'loadpilot'
  },

  // Default balancing algorithm:
  // 'round-robin' | 'weighted-round-robin' | 'least-connections' | 'ip-hash' | 'latency-based'
  defaultAlgorithm: process.env.ALGORITHM || 'round-robin',

  // Registered backend servers
  backends: [
    { id: 'srv-1', host: 'localhost', port: 3001, weight: 1, maxConns: 50 },
    { id: 'srv-2', host: 'localhost', port: 3002, weight: 2, maxConns: 50 },
    { id: 'srv-3', host: 'localhost', port: 3003, weight: 3, maxConns: 50 },
    { id: 'srv-4', host: 'localhost', port: 3004, weight: 1, maxConns: 50 }
  ],

  // Active Health Checker settings
  healthCheck: {
    enabled: true,
    intervalMs: 3000,
    timeoutMs: 1500,
    path: '/health',
    unhealthyThreshold: 2, // Fails required to mark dead
    healthyThreshold: 2    // Passes required to revive
  },

  // Circuit Breaker settings (prevent cascading failures)
  circuitBreaker: {
    failureThreshold: 3,       // consecutive failures to trip open
    cooldownPeriodMs: 6000,   // time spent in OPEN state before probe
    halfOpenMaxRequests: 1     // probe requests to test recovery
  },

  // Rate Limiting (Token Bucket per client IP)
  rateLimit: {
    enabled: true,
    tokensPerInterval: 60,     // Max requests per window
    intervalMs: 10000,         // Window: 10 seconds
    maxBurst: 80               // Capacity
  },

  // Proxy Behavior & Fault-Tolerance
  proxy: {
    maxRetries: 2,             // Retry request on another server if backend crashes mid-request
    requestTimeoutMs: 5000,    // Backend response timeout
    keepAlive: true,
    keepAliveMsecs: 10000,
    maxSockets: 100
  }
};
