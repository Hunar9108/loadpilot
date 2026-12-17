import http from 'node:http';

/**
 * Creates and manages a simulated cluster of backend microservices.
 * Supports dynamic fault injection (lag, 500 errors, crashes) for live demos.
 */
export class MockServerCluster {
  constructor(configs) {
    this.configs = configs;
    this.servers = new Map();
    this.serverStates = new Map();
  }

  startAll() {
    return Promise.all(this.configs.map(cfg => this.startServer(cfg)));
  }

  stopAll() {
    return Promise.all(Array.from(this.servers.values()).map(srv => {
      return new Promise(resolve => srv.close(resolve));
    }));
  }

  startServer(config) {
    return new Promise((resolve) => {
      const state = {
        id: config.id,
        port: config.port,
        isCrashed: false,
        errorRate: 0,       // 0 to 1 (probability of returning 500)
        artificialDelayMs: 0,
        requestsServed: 0
      };

      this.serverStates.set(config.id, state);

      const server = http.createServer((req, res) => {
        // 1. If simulated crashed, destroy socket immediately
        if (state.isCrashed) {
          req.socket.destroy();
          return;
        }

        // 2. Health check endpoint
        if (req.url === '/health') {
          if (state.isCrashed || state.errorRate >= 1.0) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'unhealthy', serverId: config.id }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok', serverId: config.id, port: config.port }));
          return;
        }

        // 3. Chaos injection: Random simulated errors
        if (Math.random() < state.errorRate) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'Internal Server Error (Simulated Chaos)',
            serverId: config.id
          }));
          return;
        }

        // 4. Normal request handling with simulated processing time
        state.requestsServed++;
        const baseLatency = Math.floor(Math.random() * 20) + 10; // 10-30ms realistic CPU work
        const totalDelay = baseLatency + state.artificialDelayMs;

        setTimeout(() => {
          if (state.isCrashed) {
            req.socket.destroy();
            return;
          }

          res.writeHead(200, {
            'Content-Type': 'application/json',
            'X-Backend-Id': config.id
          });
          res.end(JSON.stringify({
            message: `Hello from Backend Service ${config.id}!`,
            serverId: config.id,
            port: config.port,
            weight: config.weight,
            timestamp: new Date().toISOString(),
            servedCount: state.requestsServed,
            processingTimeMs: totalDelay
          }));
        }, totalDelay);
      });

      server.listen(config.port, () => {
        this.servers.set(config.id, server);
        resolve(server);
      });
    });
  }

  // Chaos API methods for interactive testing
  setCrash(id, isCrashed) {
    const s = this.serverStates.get(id);
    if (s) s.isCrashed = isCrashed;
  }

  setDelay(id, delayMs) {
    const s = this.serverStates.get(id);
    if (s) s.artificialDelayMs = delayMs;
  }

  setErrorRate(id, rate) {
    const s = this.serverStates.get(id);
    if (s) s.errorRate = rate;
  }

  getState(id) {
    return this.serverStates.get(id);
  }

  getAllStates() {
    return Array.from(this.serverStates.values());
  }
}
