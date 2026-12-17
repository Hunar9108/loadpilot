import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDBStatus } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '..', 'views', 'public');

/**
 * DashboardController (MVC Controller)
 * Handles telemetry streaming, chaos injection, algorithm switching, and static view rendering.
 */
export class DashboardController {
  constructor({ port, proxyPort, backendPool, reverseProxy, metricsCollector, mockCluster, algorithmFactory }) {
    this.port = port;
    this.proxyPort = proxyPort || 8000;
    this.backendPool = backendPool;
    this.reverseProxy = reverseProxy;
    this.metricsCollector = metricsCollector;
    this.mockCluster = mockCluster;
    this.algorithmFactory = algorithmFactory;
    this.sseClients = new Set();
    this.server = null;
    this.broadcastTimer = null;
  }

  start() {
    this.server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

      if (url.pathname === '/api/stream') {
        this.handleSSE(req, res);
      } else if (url.pathname === '/api/status' && req.method === 'GET') {
        this.handleStatus(req, res);
      } else if (url.pathname === '/api/algorithm' && req.method === 'POST') {
        this.handleSetAlgorithm(req, res);
      } else if (url.pathname === '/api/chaos/crash' && req.method === 'POST') {
        this.handleChaosCrash(req, res);
      } else if (url.pathname === '/api/chaos/lag' && req.method === 'POST') {
        this.handleChaosLag(req, res);
      } else if (url.pathname === '/api/chaos/error' && req.method === 'POST') {
        this.handleChaosError(req, res);
      } else if (url.pathname === '/api/load/burst' && req.method === 'POST') {
        this.handleLoadBurst(req, res);
      } else if (url.pathname === '/api/logs' && req.method === 'GET') {
        this.handleGetLogs(req, res, url);
      } else if (
        (url.pathname === '/api/logs' && req.method === 'DELETE') ||
        (url.pathname === '/api/logs/clear' && req.method === 'POST')
      ) {
        this.handleClearLogs(req, res);
      } else {
        this.serveStaticFile(req, res, url.pathname);
      }
    });

    this.broadcastTimer = setInterval(() => this.broadcastMetrics(), 500);
    this.broadcastTimer.unref();

    return new Promise(resolve => this.server.listen(this.port, resolve));
  }

  stop() {
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    for (const client of this.sseClients) {
      try {
        client.end();
      } catch {
        // Ignore already-closed SSE connections
      }
    }
    this.sseClients.clear();
    if (this.server) {
      return new Promise(resolve => this.server.close(resolve));
    }
    return Promise.resolve();
  }

  handleSSE(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });

    this.sseClients.add(res);

    const initialData = this.getSystemSnapshot();
    res.write(`data: ${JSON.stringify(initialData)}\n\n`);

    req.on('close', () => {
      this.sseClients.delete(res);
    });
  }

  broadcastMetrics() {
    if (this.sseClients.size === 0) return;
    const data = JSON.stringify(this.getSystemSnapshot());
    for (const client of this.sseClients) {
      try {
        client.write(`data: ${data}\n\n`);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  getSystemSnapshot() {
    const backends = this.backendPool.getBackends().map(b => {
      const mockState = this.mockCluster ? this.mockCluster.getState(b.id) : null;
      return {
        id: b.id,
        host: b.host,
        port: b.port,
        weight: b.weight,
        isAlive: b.isAlive !== false,
        isHealthy: b.isAlive !== false,
        isSimulatedCrashed: mockState ? mockState.isCrashed : false,
        circuitState: b.circuitBreaker ? (b.circuitBreaker.getState ? b.circuitBreaker.getState() : b.circuitBreaker.state) : 'CLOSED',
        activeConnections: b.activeConnections,
        totalRequests: b.totalRequests,
        failedRequests: b.failedRequests,
        avgResponseTimeMs: Math.round(b.avgResponseTimeMs || 0),
        isCrashed: mockState ? mockState.isCrashed : false,
        artificialDelayMs: mockState ? mockState.artificialDelayMs : 0,
        errorRate: mockState ? mockState.errorRate : 0
      };
    });

    return {
      timestamp: Date.now(),
      algorithm: this.reverseProxy.getAlgorithmName(),
      availableAlgorithms: this.algorithmFactory.getAvailableNames(),
      database: getDBStatus(),
      metrics: this.metricsCollector ? (this.metricsCollector.getSummary ? this.metricsCollector.getSummary() : this.metricsCollector.getSnapshot()) : {},
      backends
    };
  }

  async handleGetLogs(req, res, url) {
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100));
    const backendId = url.searchParams.get('backendId') || null;
    const logs = this.metricsCollector ? await this.metricsCollector.getPersistedLogs(limit, backendId) : [];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ count: logs.length, logs }));
  }

  async handleClearLogs(req, res) {
    if (this.metricsCollector && this.metricsCollector.clearAll) {
      await this.metricsCollector.clearAll();
      this.broadcastMetrics();
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, message: 'Metrics and MongoDB logs cleared.' }));
  }

  handleStatus(req, res) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(this.getSystemSnapshot()));
  }

  async handleSetAlgorithm(req, res) {
    const body = await this.readJSONBody(req);
    const algo = body?.algorithm;

    try {
      this.reverseProxy.setAlgorithm(algo);
      this.broadcastMetrics();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, algorithm: algo }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
  }

  async handleChaosCrash(req, res) {
    if (!this.mockCluster) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Mock cluster not running in standalone mode' }));
      return;
    }

    const body = await this.readJSONBody(req);
    const { serverId, isCrashed } = body;
    const crashFlag = Boolean(isCrashed);
    this.mockCluster.setCrash(serverId, crashFlag);
    if (!crashFlag) {
      this.backendPool.manualSetAlive(serverId, true);
    }
    this.broadcastMetrics();

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, serverId, isCrashed: crashFlag }));
  }

  async handleChaosLag(req, res) {
    if (!this.mockCluster) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Mock cluster not running in standalone mode' }));
      return;
    }

    const body = await this.readJSONBody(req);
    const { serverId, delayMs } = body;
    this.mockCluster.setDelay(serverId, Number(delayMs) || 0);
    this.broadcastMetrics();

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, serverId, delayMs }));
  }

  async handleChaosError(req, res) {
    if (!this.mockCluster) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Mock cluster not running in standalone mode' }));
      return;
    }

    const body = await this.readJSONBody(req);
    const { serverId, rate } = body;
    this.mockCluster.setErrorRate(serverId, Number(rate) || 0);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, serverId, rate }));
  }

  async handleLoadBurst(req, res) {
    const body = await this.readJSONBody(req);
    const count = Math.min(100, Math.max(5, Number(body?.count) || 25));

    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: `Triggered ${count} concurrent requests burst` }));

    const lbPort = this.proxyPort;
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const r = http.get(`http://localhost:${lbPort}/api/test?req=${i}`, (resp) => {
          resp.resume();
        });
        r.on('error', () => {});
      }, i * 20);
    }
  }

  serveStaticFile(req, res, pathname) {
    let safePath = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.join(PUBLIC_DIR, safePath);

    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (err2, indexData) => {
          if (err2) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(indexData);
        });
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentTypes = {
        '.html': 'text/html',
        '.css': 'text/css',
        '.js': 'text/javascript',
        '.json': 'application/json',
        '.svg': 'image/svg+xml'
      };

      res.writeHead(200, { 'Content-Type': contentTypes[ext] || 'application/octet-stream' });
      res.end(data);
    });
  }

  readJSONBody(req) {
    return new Promise((resolve) => {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        try {
          resolve(JSON.parse(body || '{}'));
        } catch {
          resolve({});
        }
      });
      req.on('error', () => resolve({}));
    });
  }
}

export const DashboardServer = DashboardController;

