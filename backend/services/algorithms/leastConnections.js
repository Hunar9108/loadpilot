
export class LeastConnectionsAlgorithm {
  constructor() {
    this.name = 'least-connections';
  }

  select(backends) {
    if (!backends || backends.length === 0) {
      return null;
    }

    let leastBusyServer = backends[0];

    for (let i = 1; i < backends.length; i++) {
      const currentConns = backends[i].activeConnections || 0;
      const minConns = leastBusyServer.activeConnections || 0;

      if (currentConns < minConns) {
        leastBusyServer = backends[i];
      }
    }

    return leastBusyServer;
  }
}
