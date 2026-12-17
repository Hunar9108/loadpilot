import { RoundRobinAlgorithm } from './roundRobin.js';
import { WeightedRoundRobinAlgorithm } from './weightedRoundRobin.js';
import { LeastConnectionsAlgorithm } from './leastConnections.js';
import { IpHashAlgorithm } from './ipHash.js';
import { LatencyBasedAlgorithm } from './latencyBased.js';

export class AlgorithmFactory {
  constructor() {
    this.algorithms = {
      'round-robin': new RoundRobinAlgorithm(),
      'weighted-round-robin': new WeightedRoundRobinAlgorithm(),
      'least-connections': new LeastConnectionsAlgorithm(),
      'ip-hash': new IpHashAlgorithm(),
      'latency-based': new LatencyBasedAlgorithm()
    };
  }

  getAlgorithm(name) {
    const algo = this.algorithms[name];
    if (!algo) {
      throw new Error(`Unknown load balancing algorithm: ${name}. Available: ${this.getAvailableNames().join(', ')}`);
    }
    return algo;
  }

  getAvailableNames() {
    return Object.keys(this.algorithms);
  }
}

export {
  RoundRobinAlgorithm,
  WeightedRoundRobinAlgorithm,
  LeastConnectionsAlgorithm,
  IpHashAlgorithm,
  LatencyBasedAlgorithm
};
