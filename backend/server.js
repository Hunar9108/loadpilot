import http from 'node:http';
import { config } from './config/config.js';
import { connectDB, disconnectDB } from './config/db.js';
import { BackendPool } from './models/backendPool.js';
import { ProxyController } from './controllers/proxyController.js';
import { AlgorithmFactory } from './services/algorithms/index.js';
import { HealthChecker } from './health/healthChecker.js';
import { TokenBucketRateLimiter } from './models/rateLimiter.js';
import { MetricsCollector } from './models/metricsModel.js';
import { MockServerCluster } from './simulation/mockServers.js';
import { DashboardController } from './controllers/dashboardController.js';

async function bootstrap() {
  console.log(`\n======================================================`);
  console.log(`⚡ Initializing LoadPilot Layer-7 MVC Backend Cluster`);
  console.log(`======================================================`);

  // 1. Models Layer: Pool & Circuit Breakers
  const backendPool = new BackendPool(config.backends, config.circuitBreaker);

  // 2. Database Layer: Connect to MongoDB (if enabled) & restore historical metrics
  if (config.mongodb?.enabled) {
    await connectDB(config.mongodb.uri);
  }

  // 3. Services Layer: Algorithms
  const algorithmFactory = new AlgorithmFactory();

  // 4. Health Monitoring Controller
  const healthChecker = new HealthChecker(backendPool, config.healthCheck);

  // 5. Rate Limiter Model & Metrics Collector Model
  const rateLimiter = config.rateLimit.enabled ? new TokenBucketRateLimiter(config.rateLimit) : null;
  const metricsCollector = new MetricsCollector(backendPool);
  await metricsCollector.loadFromDB();

  // 5. Proxy Controller Layer
  const reverseProxy = new ProxyController(backendPool, algorithmFactory, {
    defaultAlgorithm: config.defaultAlgorithm,
    rateLimiter,
    metricsCollector,
    maxRetries: config.proxy.maxRetries,
    requestTimeoutMs: config.proxy.requestTimeoutMs
  });

  // 6. Microservices Simulation Cluster
  let mockCluster = null;
  if (process.env.STANDALONE !== 'true') {
    mockCluster = new MockServerCluster(config.backends);
    await mockCluster.startAll();
    console.log(`✅ [Cluster] 4 Backend Services running on ports: ${config.backends.map(b => b.port).join(', ')}`);
  }

  // 7. Active Health Checks
  if (config.healthCheck.enabled) {
    healthChecker.start();
    console.log(`✅ [Health] Background health checker active (interval: ${config.healthCheck.intervalMs}ms)`);
  }

  // 8. Primary Proxy HTTP Server (:8000)
  const proxyServer = http.createServer((req, res) => {
    reverseProxy.handleRequest(req, res);
  });

  await new Promise(resolve => proxyServer.listen(config.port, resolve));
  console.log(`✅ [Proxy] Reverse Proxy listening at: http://localhost:${config.port}`);

  // 9. Dashboard Controller & Real-Time Telemetry Views (:8080)
  const dashboard = new DashboardController({
    port: config.dashboardPort,
    proxyPort: config.port,
    backendPool,
    reverseProxy,
    metricsCollector,
    mockCluster,
    algorithmFactory
  });

  await dashboard.start();
  console.log(`✅ [Dashboard] Web Telemetry UI running at: http://localhost:${config.dashboardPort}`);
  console.log(`\n🚀 System ready for live traffic and chaos testing!\n`);

  const shutdown = async () => {
    console.log('\n🛑 Shutting down LoadPilot gracefully...');
    healthChecker.stop();
    await metricsCollector.flushToDB().catch(() => {});
    await dashboard.stop();
    await new Promise(resolve => proxyServer.close(resolve));
    if (mockCluster) {
      await mockCluster.stopAll();
    }
    await disconnectDB();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch(err => {
  console.error('Fatal initialization error:', err);
  process.exit(1);
});

