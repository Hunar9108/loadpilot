import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { RoundRobinAlgorithm } from '../backend/services/algorithms/roundRobin.js';
import { WeightedRoundRobinAlgorithm } from '../backend/services/algorithms/weightedRoundRobin.js';
import { LeastConnectionsAlgorithm } from '../backend/services/algorithms/leastConnections.js';
import { IpHashAlgorithm } from '../backend/services/algorithms/ipHash.js';
import { LatencyBasedAlgorithm } from '../backend/services/algorithms/latencyBased.js';
import { AlgorithmFactory } from '../backend/services/algorithms/index.js';
import { CircuitBreaker, CircuitState } from '../backend/models/circuitBreaker.js';
import { BackendPool } from '../backend/models/backendPool.js';
import { MetricsCollector } from '../backend/models/metricsModel.js';

describe('1. Load Balancing Algorithms Suite (Services Layer)', () => {
  const dummyBackends = [
    { id: 'srv-1', weight: 1, activeConnections: 5, avgResponseTimeMs: 20 },
    { id: 'srv-2', weight: 3, activeConnections: 1, avgResponseTimeMs: 10 },
    { id: 'srv-3', weight: 2, activeConnections: 8, avgResponseTimeMs: 35 }
  ];

  test('Round Robin should cycle through all healthy backends sequentially', () => {
    const rr = new RoundRobinAlgorithm();
    assert.equal(rr.select(dummyBackends).id, 'srv-1');
    assert.equal(rr.select(dummyBackends).id, 'srv-2');
    assert.equal(rr.select(dummyBackends).id, 'srv-3');
    assert.equal(rr.select(dummyBackends).id, 'srv-1'); // wraps around
  });

  test('Least Connections should select backend with fewest active connections', () => {
    const lc = new LeastConnectionsAlgorithm();
    const selected = lc.select(dummyBackends);
    assert.equal(selected.id, 'srv-2'); // activeConnections = 1
  });

  test('IP Hash should deterministically map the same IP to the exact same backend', () => {
    const ipHash = new IpHashAlgorithm();
    const reqA = { socket: { remoteAddress: '192.168.1.100' }, headers: {} };
    const reqB = { socket: { remoteAddress: '192.168.1.100' }, headers: {} };
    const reqC = { socket: { remoteAddress: '10.0.0.5' }, headers: {} };

    const selectedA = ipHash.select(dummyBackends, reqA);
    const selectedB = ipHash.select(dummyBackends, reqB);
    assert.equal(selectedA.id, selectedB.id, 'Same client IP must always hit the same backend');
  });

  test('Smooth Weighted Round Robin should distribute proportionally to weights without grouping bursts', () => {
    const wrr = new WeightedRoundRobinAlgorithm();
    const backends = [
      { id: 'A', weight: 4, currentWeight: 0 },
      { id: 'B', weight: 2, currentWeight: 0 },
      { id: 'C', weight: 1, currentWeight: 0 }
    ];

    const distribution = { A: 0, B: 0, C: 0 };
    for (let i = 0; i < 70; i++) {
      const chosen = wrr.select(backends);
      distribution[chosen.id]++;
    }

    assert.equal(distribution.A, 40);
    assert.equal(distribution.B, 20);
    assert.equal(distribution.C, 10);
  });

  test('Latency-Based should select backend with lowest average response time', () => {
    const lb = new LatencyBasedAlgorithm();
    const selected = lb.select(dummyBackends);
    assert.equal(selected.id, 'srv-2'); // avgResponseTimeMs = 10
  });

  test('AlgorithmFactory should return distinct algorithm instances for all 5 strategies', () => {
    const factory = new AlgorithmFactory();
    assert.equal(factory.getAlgorithm('round-robin').name, 'round-robin');
    assert.equal(factory.getAlgorithm('weighted-round-robin').name, 'weighted-round-robin');
    assert.equal(factory.getAlgorithm('least-connections').name, 'least-connections');
    assert.equal(factory.getAlgorithm('ip-hash').name, 'ip-hash');
    assert.equal(factory.getAlgorithm('latency-based').name, 'latency-based');
  });
});

describe('2. Fault Tolerance & Circuit Breaker Suite (Models Layer)', () => {
  test('Circuit Breaker trips from CLOSED to OPEN after failureThreshold consecutive failures', () => {
    const breaker = new CircuitBreaker('test-srv', { failureThreshold: 3, cooldownPeriodMs: 500 });
    
    assert.equal(breaker.state, CircuitState.CLOSED);
    assert.equal(breaker.canExecute(), true);

    breaker.recordFailure(new Error('500 Error'));
    breaker.recordFailure(new Error('500 Error'));
    assert.equal(breaker.state, CircuitState.CLOSED);

    breaker.recordFailure(new Error('Connection Timeout'));
    assert.equal(breaker.state, CircuitState.OPEN);
    assert.equal(breaker.canExecute(), false, 'Open circuit breaker must block traffic');
  });

  test('Circuit Breaker transitions to HALF_OPEN after cooldown and resets on success', async () => {
    const breaker = new CircuitBreaker('test-srv', { failureThreshold: 2, cooldownPeriodMs: 50 });
    breaker.recordFailure(new Error('Fail 1'));
    breaker.recordFailure(new Error('Fail 2'));
    assert.equal(breaker.state, CircuitState.OPEN);

    // Wait for cooldown period
    await new Promise(r => setTimeout(r, 60));

    // canExecute should trip to HALF_OPEN
    assert.equal(breaker.canExecute(), true);
    assert.equal(breaker.state, CircuitState.HALF_OPEN);

    // Trial probe succeeds
    breaker.recordSuccess();
    assert.equal(breaker.state, CircuitState.CLOSED);
  });
});

describe('3. Backend Pool & EWMA Suite (Models Layer)', () => {
  test('Backend Pool properly acquires and releases connections, updating EWMA latency', () => {
    const pool = new BackendPool([
      { id: 'node-1', port: 9001, weight: 1 }
    ]);

    const node = pool.getBackendById('node-1');
    assert.equal(node.activeConnections, 0);

    pool.acquireConnection(node);
    assert.equal(node.activeConnections, 1);
    assert.equal(node.totalRequests, 1);

    pool.releaseConnection(node, 50, true);
    assert.equal(node.activeConnections, 0);
    assert.equal(node.successfulRequests, 1);
    assert.ok(node.avgResponseTimeMs > 0);
  });

  test('MetricsCollector tracks requests, retries, and clears state cleanly', async () => {
    const pool = new BackendPool([{ id: 'node-1', port: 9001, weight: 1 }]);
    const metrics = new MetricsCollector(pool);

    metrics.recordRequest({
      requestId: 'req-1',
      method: 'GET',
      url: '/api/test',
      backendId: 'node-1',
      statusCode: 200,
      latencyMs: 12.5,
      clientIp: '127.0.0.1',
      retried: true
    });

    const snap = metrics.getSnapshot();
    assert.equal(snap.totalRequests, 1);
    assert.equal(snap.successfulRequests, 1);
    assert.equal(snap.retriedRequests, 1);
    assert.equal(snap.recentRequests.length, 1);

    await metrics.clearAll();
    assert.equal(metrics.getSnapshot().totalRequests, 0);
    assert.equal(metrics.getSnapshot().recentRequests.length, 0);
  });
});

