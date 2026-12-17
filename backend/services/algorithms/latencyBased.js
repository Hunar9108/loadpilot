
export class LatencyBasedAlgorithm {
  constructor() {
    this.name = 'latency-based';
  }

  select(backends) {
    if (!backends || backends.length === 0) {
      return null;
    }

    let fastestServer = backends[0];

    for (let i = 1; i < backends.length; i++) {
      const currentLatency = backends[i].avgResponseTimeMs ?? Infinity;
      const minLatency = fastestServer.avgResponseTimeMs ?? Infinity;

      if (currentLatency < minLatency) {
        fastestServer = backends[i];
      }
    }

    return fastestServer;
  }
}
