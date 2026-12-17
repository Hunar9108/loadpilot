import http from "node:http";
import { EventEmitter } from "node:events";

/**
 * HealthChecker periodically sends active HTTP probes to all registered backends.
 * Dynamically marks failing nodes as dead and revives recovered nodes.
 */
export class HealthChecker extends EventEmitter {
  constructor(backendPool, options = {}) {
    super();
    this.backendPool = backendPool;
    this.intervalMs = options.intervalMs || 3000;
    this.timeoutMs = options.timeoutMs || 1500;
    this.path = options.path || "/health";
    this.timer = null;
    this.isRunning = false;
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.timer = setInterval(() => this.checkAll(), this.intervalMs);
    // Initial immediate probe
    this.checkAll();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
  }

  async checkAll() {
    const backends = this.backendPool.getBackends();
    const results = await Promise.allSettled(
      backends.map((b) => this.checkBackend(b))
    );
    this.emit("healthCheckSweepCompleted", results);
  }

  checkBackend(backend) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      const req = http.request(
        {
          host: backend.host,
          port: backend.port,
          path: this.path,
          method: "GET",
          timeout: this.timeoutMs,
          headers: {
            "User-Agent": "LoadPilot-HealthChecker/1.0",
            Connection: "close",
          },
        },
        (res) => {
          const duration = Date.now() - startTime;
          const isHealthy = res.statusCode >= 200 && res.statusCode < 300;

          // Consume response to free up sockets
          res.resume();

          this.backendPool.setHealth(backend.id, isHealthy);
          this.emit("healthChecked", {
            backendId: backend.id,
            isHealthy,
            statusCode: res.statusCode,
            durationMs: duration,
          });
          resolve({
            backendId: backend.id,
            isHealthy,
            statusCode: res.statusCode,
          });
        }
      );

      req.on("timeout", () => {
        req.destroy(new Error("Health check timeout"));
      });

      req.on("error", (err) => {
        this.backendPool.setHealth(backend.id, false);
        this.emit("healthChecked", {
          backendId: backend.id,
          isHealthy: false,
          error: err.code || err.message,
          durationMs: Date.now() - startTime,
        });
        resolve({ backendId: backend.id, isHealthy: false, error: err.code });
      });

      req.end();
    });
  }
}
