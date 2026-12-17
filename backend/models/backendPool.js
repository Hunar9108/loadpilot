import { EventEmitter } from 'node:events';
import { CircuitBreaker } from './circuitBreaker.js';

export class BackendPool extends EventEmitter {
  constructor(initialBackends = [], circuitBreakerOptions = {}) {
    super();
    this.backends = [];
    this.circuitBreakerOptions = circuitBreakerOptions;

    for (const b of initialBackends) {
      this.addBackend(b);
    }
  }

  addBackend(serverConfig) {
    const backend = {
      id: serverConfig.id || `srv-${this.backends.length + 1}`,
      host: serverConfig.host || 'localhost',
      port: serverConfig.port,
      url: `http://${serverConfig.host || 'localhost'}:${serverConfig.port}`,
      weight: serverConfig.weight || 1,
      currentWeight: 0, // For Smooth Weighted Round Robin
      maxConns: serverConfig.maxConns || 100,

      // Dynamic operational stats
      isAlive: true,
      activeConnections: 0,
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,

      // Latency tracking using Exponentially Weighted Moving Average (EWMA)
      avgResponseTimeMs: 15.0,
      lastResponseTimeMs: 15.0,

      // Health check track records
      consecutiveFails: 0,
      consecutivePasses: 0,
      lastHealthCheck: Date.now(),

      // Fault tolerance circuit breaker
      circuitBreaker: new CircuitBreaker(serverConfig.id, this.circuitBreakerOptions)
    };

    backend.circuitBreaker.on('stateChange', (event) => {
      this.emit('circuitBreakerStateChange', event);
    });

    this.backends.push(backend);
    this.emit('backendAdded', backend);
    return backend;
  }

  getBackends() {
    return this.backends;
  }

  getBackendById(id) {
    return this.backends.find(b => b.id === id);
  }

  /**
   * Returns nodes that are currently healthy, not circuit-broken,
   * and under their concurrency capacity.
   */
  getHealthyBackends() {
    return this.backends.filter(b =>
      b.isAlive &&
      b.circuitBreaker.canExecute() &&
      b.activeConnections < b.maxConns
    );
  }

  /**
   * Called when a request begins routing to this backend.
   */
  acquireConnection(backend) {
    backend.activeConnections++;
    backend.totalRequests++;
    this.emit('connectionAcquired', { backendId: backend.id, activeConnections: backend.activeConnections });
  }

  /**
   * Called when a request completes or fails.
   */
  releaseConnection(backend, durationMs, isSuccess = true, error = null) {
    backend.activeConnections = Math.max(0, backend.activeConnections - 1);
    backend.lastResponseTimeMs = durationMs;

    // Smooth EWMA: alpha = 0.2 gives weight to recent history while damping outliers
    const alpha = 0.2;
    backend.avgResponseTimeMs = Number((alpha * durationMs + (1 - alpha) * backend.avgResponseTimeMs).toFixed(2));

    if (isSuccess) {
      backend.successfulRequests++;
      backend.circuitBreaker.recordSuccess();
    } else {
      backend.failedRequests++;
      backend.circuitBreaker.recordFailure(error);
      this.emit('backendRequestFailed', { backendId: backend.id, error: error?.message });
    }

    this.emit('connectionReleased', {
      backendId: backend.id,
      activeConnections: backend.activeConnections,
      durationMs,
      isSuccess
    });
  }

  /**
   * Updates health status from active health checks
   */
  setHealth(backendId, isHealthy) {
    const backend = this.getBackendById(backendId);
    if (!backend) return;

    backend.lastHealthCheck = Date.now();

    if (isHealthy) {
      backend.consecutivePasses++;
      backend.consecutiveFails = 0;
      if (!backend.isAlive && backend.consecutivePasses >= 2) {
        backend.isAlive = true;
        backend.circuitBreaker.reset();
        this.emit('backendRevived', backend);
      }
    } else {
      backend.consecutiveFails++;
      backend.consecutivePasses = 0;
      if (backend.isAlive && backend.consecutiveFails >= 2) {
        backend.isAlive = false;
        this.emit('backendMarkedDead', backend);
      }
    }
  }

  /**
   * Manual intervention (used by demo dashboard to kill/revive nodes on the fly)
   */
  manualSetAlive(backendId, isAlive) {
    const backend = this.getBackendById(backendId);
    if (!backend) return;
    backend.isAlive = isAlive;
    if (isAlive) {
      backend.circuitBreaker.reset();
      backend.consecutiveFails = 0;
    }
    this.emit('backendStatusChanged', backend);
  }
}
