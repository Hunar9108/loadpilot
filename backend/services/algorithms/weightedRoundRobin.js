
export class WeightedRoundRobinAlgorithm {
  constructor() {
    this.name = 'weighted-round-robin';
  }

  select(backends) {
    if (!backends || backends.length === 0) {
      return null;
    }

    let totalWeight = 0;
    let bestServer = null;

    for (const server of backends) {
      const weight = server.weight || 1;
      server.currentWeight = (server.currentWeight || 0) + weight;
      totalWeight += weight;

      if (!bestServer || server.currentWeight > bestServer.currentWeight) {
        bestServer = server;
      }
    }

    if (bestServer) {
      bestServer.currentWeight -= totalWeight;
    }

    return bestServer || backends[0];
  }
}
