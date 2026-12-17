import { EventEmitter } from 'node:events';
import { isDBConnected } from '../config/db.js';
import { RequestLog } from './requestLogModel.js';
import { ClusterStats } from './clusterStatsModel.js';

/**
 * MetricsCollector gathers real-time telemetry (QPS, latency, status codes, recent logs)
 * in RAM for microsecond speed, and asynchronously persists them to MongoDB.
 */
export class MetricsCollector extends EventEmitter {
  constructor(backendPool = null) {
    super();
    this.backendPool = backendPool;

    this.totalRequests = 0;
    this.successfulRequests = 0;
    this.failedRequests = 0;
    this.retriedRequests = 0;
    this.rateLimitedRequests = 0;
    this.persistedLogsCount = 0;

    this.statusCodes = {
      '2xx': 0,
      '3xx': 0,
      '4xx': 0,
      '5xx': 0
    };

    this.recentRequests = []; // Max 50 in RAM
    this.maxRecentLogs = 50;

    // Real-time QPS calculator
    this.requestsInCurrentSecond = 0;
    this.currentQPS = 0;
    this.avgLatencyMs = 0;
    this.recentLatencies = [];

    // Rolling 30-data-point time series
    this.history = [];
    this.maxHistoryPoints = 30;

    this.dirtyStats = false;
    this.syncTimer = null;

    this.ticker = setInterval(() => this.tick(), 1000);
    this.ticker.unref();
  }

  setBackendPool(backendPool) {
    this.backendPool = backendPool;
  }

  /**
   * Restore cumulative metrics, backend counts, and recent logs from MongoDB on startup.
   */
  async loadFromDB() {
    if (!isDBConnected()) return;

    try {
      const stats = await ClusterStats.findOne({ key: 'global' }).lean();
      if (stats) {
        this.totalRequests = stats.totalRequests || 0;
        this.successfulRequests = stats.successfulRequests || 0;
        this.failedRequests = stats.failedRequests || 0;
        this.retriedRequests = stats.retriedRequests || 0;
        this.rateLimitedRequests = stats.rateLimitedRequests || 0;
        this.statusCodes = {
          '2xx': stats.statusCodes?.['2xx'] || 0,
          '3xx': stats.statusCodes?.['3xx'] || 0,
          '4xx': stats.statusCodes?.['4xx'] || 0,
          '5xx': stats.statusCodes?.['5xx'] || 0
        };

        if (this.backendPool && stats.backendStats) {
          for (const backend of this.backendPool.getBackends()) {
            const saved = stats.backendStats[backend.id];
            if (saved) {
              backend.totalRequests = saved.totalRequests || 0;
              backend.successfulRequests = saved.successfulRequests || 0;
              backend.failedRequests = saved.failedRequests || 0;
              backend.avgResponseTimeMs = saved.avgResponseTimeMs || 15;
            }
          }
        }
      }

      const [logs, totalLogDocs] = await Promise.all([
        RequestLog.find({}).sort({ timestamp: -1 }).limit(this.maxRecentLogs).lean(),
        RequestLog.countDocuments({})
      ]);

      this.recentRequests = logs;
      this.persistedLogsCount = totalLogDocs;

      console.log(
        `✅ [MongoDB] Restored ${this.totalRequests} total requests and ${logs.length} recent logs (${totalLogDocs} stored in DB)`
      );
    } catch (err) {
      console.warn(`⚠️  [MongoDB] Failed to load previous metrics: ${err.message}`);
    }
  }

  tick() {
    this.currentQPS = this.requestsInCurrentSecond;
    this.requestsInCurrentSecond = 0;

    if (this.recentLatencies.length > 0) {
      const sum = this.recentLatencies.reduce((a, b) => a + b, 0);
      this.avgLatencyMs = Number((sum / this.recentLatencies.length).toFixed(1));
      this.recentLatencies = [];
    }

    this.history.push({
      time: new Date().toLocaleTimeString(),
      qps: this.currentQPS,
      latency: this.avgLatencyMs
    });

    if (this.history.length > this.maxHistoryPoints) {
      this.history.shift();
    }

    if (this.dirtyStats) {
      this.flushToDB().catch(() => {});
    }

    this.emit('metricsUpdated', this.getSnapshot());
  }

  recordRequest({
    requestId,
    method,
    url,
    backendId,
    statusCode,
    latencyMs,
    clientIp,
    retried = false,
    error = null
  }) {
    this.totalRequests++;
    this.requestsInCurrentSecond++;
    this.recentLatencies.push(latencyMs);

    if (retried) this.retriedRequests++;

    const category = `${Math.floor(statusCode / 100)}xx`;
    if (this.statusCodes[category] !== undefined) {
      this.statusCodes[category]++;
    }

    if (statusCode >= 200 && statusCode < 400) {
      this.successfulRequests++;
    } else if (statusCode >= 500) {
      this.failedRequests++;
    }

    const logEntry = {
      requestId,
      timestamp: Date.now(),
      timeFormatted: new Date().toLocaleTimeString(),
      method,
      url,
      backendId,
      statusCode,
      latencyMs: Number(latencyMs.toFixed(1)),
      clientIp,
      retried,
      error
    };

    this.recentRequests.unshift(logEntry);
    if (this.recentRequests.length > this.maxRecentLogs) {
      this.recentRequests.pop();
    }

    this.dirtyStats = true;
    this.scheduleStatsFlush();

    // Non-blocking async log insert to MongoDB
    if (isDBConnected()) {
      this.persistedLogsCount++;
      RequestLog.create(logEntry).catch(() => {});
    }

    this.emit('requestLogged', logEntry);
  }

  recordRateLimit(clientIp) {
    this.totalRequests++;
    this.rateLimitedRequests++;
    this.statusCodes['4xx']++;
    this.dirtyStats = true;
    this.scheduleStatsFlush();
  }

  scheduleStatsFlush() {
    if (this.syncTimer || !isDBConnected()) return;
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      this.flushToDB().catch(() => {});
    }, 500);
    this.syncTimer.unref();
  }

  async flushToDB() {
    if (!isDBConnected()) return;
    this.dirtyStats = false;

    const backendStats = {};
    if (this.backendPool) {
      for (const b of this.backendPool.getBackends()) {
        backendStats[b.id] = {
          totalRequests: b.totalRequests,
          successfulRequests: b.successfulRequests,
          failedRequests: b.failedRequests,
          avgResponseTimeMs: b.avgResponseTimeMs
        };
      }
    }

    await ClusterStats.findOneAndUpdate(
      { key: 'global' },
      {
        $set: {
          totalRequests: this.totalRequests,
          successfulRequests: this.successfulRequests,
          failedRequests: this.failedRequests,
          retriedRequests: this.retriedRequests,
          rateLimitedRequests: this.rateLimitedRequests,
          statusCodes: { ...this.statusCodes },
          backendStats,
          updatedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );
  }

  async getPersistedLogs(limit = 100, backendId = null) {
    if (!isDBConnected()) {
      return this.recentRequests;
    }
    const query = backendId ? { backendId } : {};
    return RequestLog.find(query).sort({ timestamp: -1 }).limit(limit).lean();
  }

  async clearAll() {
    this.totalRequests = 0;
    this.successfulRequests = 0;
    this.failedRequests = 0;
    this.retriedRequests = 0;
    this.rateLimitedRequests = 0;
    this.persistedLogsCount = 0;
    this.statusCodes = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    this.recentRequests = [];
    this.history = [];
    this.dirtyStats = false;

    if (this.backendPool) {
      for (const b of this.backendPool.getBackends()) {
        b.totalRequests = 0;
        b.successfulRequests = 0;
        b.failedRequests = 0;
        b.avgResponseTimeMs = 15;
      }
    }

    if (isDBConnected()) {
      await Promise.all([
        RequestLog.deleteMany({}),
        ClusterStats.deleteMany({ key: 'global' })
      ]);
    }
  }

  getSnapshot() {
    return {
      totalRequests: this.totalRequests,
      successfulRequests: this.successfulRequests,
      failedRequests: this.failedRequests,
      retriedRequests: this.retriedRequests,
      rateLimitedRequests: this.rateLimitedRequests,
      persistedLogsCount: this.persistedLogsCount,
      currentQPS: this.currentQPS,
      avgLatencyMs: this.avgLatencyMs,
      statusCodes: { ...this.statusCodes },
      history: [...this.history],
      recentRequests: [...this.recentRequests]
    };
  }

  getSummary() {
    return this.getSnapshot();
  }
}
