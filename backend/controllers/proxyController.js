import http from "node:http";
import crypto from "node:crypto";

export class ProxyController {
  constructor(backendPool, algorithmFactory, options = {}) {
    this.backendPool = backendPool;
    this.algorithmFactory = algorithmFactory;
    this.algorithmName = options.defaultAlgorithm || "round-robin";
    this.currentAlgorithm = this.algorithmFactory.getAlgorithm(
      this.algorithmName
 );

    this.rateLimiter = options.rateLimiter || null;
    this.metricsCollector = options.metricsCollector || null;

    this.maxRetries = options.maxRetries !== undefined ? options.maxRetries : 2;
    this.requestTimeoutMs = options.requestTimeoutMs || 5000;

    this.httpAgent = new http.Agent({
      keepAlive: true,
      keepAliveMsecs: 10000,
      maxSockets: 100,
      maxFreeSockets: 20,
      timeout: 30000,
    });
  }

  setAlgorithm(algorithmName) {
    this.currentAlgorithm = this.algorithmFactory.getAlgorithm(algorithmName);
    this.algorithmName = algorithmName;
  }

  getAlgorithmName() {
    return this.algorithmName;
  }

  async handleRequest(clientReq, clientRes) {
    const startTime = Date.now();
    const requestId = crypto.randomUUID();
    const clientIp =
      clientReq.headers["x-forwarded-for"]?.split(",")[0].trim() ||
      clientReq.socket.remoteAddress ||
      "127.0.0.1";

    if (this.rateLimiter) {
      const rateCheck = this.rateLimiter.isAllowed(clientIp);
      if (!rateCheck.allowed) {
        if (this.metricsCollector) {
          this.metricsCollector.recordRateLimit(clientIp);
        }
        clientRes.writeHead(429, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Retry-After": String(rateCheck.retryAfterSec),
          "X-RateLimit-Remaining": "0",
          "X-Request-ID": requestId,
        });
        clientRes.end(
          JSON.stringify({
            error: "Too Many Requests",
            message: `Rate limit exceeded. Try again in ${rateCheck.retryAfterSec} seconds.`,
            requestId,
          })
        );
        return;
      }
    }

    let bodyBuffer = null;
    if (["POST", "PUT", "PATCH"].includes(clientReq.method)) {
      try {
        bodyBuffer = await this.readRequestBody(clientReq);
      } catch (err) {
        clientRes.writeHead(400, { "Content-Type": "application/json" });
        clientRes.end(
          JSON.stringify({
            error: "Failed to read request body",
            details: err.message,
          })
        );
        return;
      }
    }

    await this.dispatchWithRetry(clientReq, clientRes, bodyBuffer, {
      requestId,
      clientIp,
      startTime,
      retriesLeft: this.maxRetries,
      attemptedBackends: new Set(),
    });
  }

  async dispatchWithRetry(clientReq, clientRes, bodyBuffer, context) {
    const healthyBackends = this.backendPool
      .getHealthyBackends()
      .filter((b) => !context.attemptedBackends.has(b.id));

    if (healthyBackends.length === 0) {
      const duration = Date.now() - context.startTime;
      if (this.metricsCollector) {
        this.metricsCollector.recordRequest({
          requestId: context.requestId,
          method: clientReq.method,
          url: clientReq.url,
          backendId: "none",
          statusCode: 503,
          latencyMs: duration,
          clientIp: context.clientIp,
          error: "No healthy backend servers available",
        });
      }

      if (!clientRes.headersSent) {
        clientRes.writeHead(503, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "X-Request-ID": context.requestId,
        });
        clientRes.end(
          JSON.stringify({
            error: "Service Unavailable",
            message:
              "All backend instances are unhealthy, circuit-broken, or overloaded.",
            requestId: context.requestId,
          })
        );
      }
      return;
    }

    const selectedBackend = this.currentAlgorithm.select(
      healthyBackends,
      clientReq
    );
    if (!selectedBackend) {
      return this.dispatchWithRetry(clientReq, clientRes, bodyBuffer, {
        ...context,
        attemptedBackends: new Set(),
      });
    }

    context.attemptedBackends.add(selectedBackend.id);
    const backendStartTime = Date.now();
    this.backendPool.acquireConnection(selectedBackend);

    try {
      await this.forwardToBackend(
        selectedBackend,
        clientReq,
        clientRes,
        bodyBuffer,
        context,
        backendStartTime
      );
    } catch (error) {
      const backendDuration = Date.now() - backendStartTime;
      this.backendPool.releaseConnection(
        selectedBackend,
        backendDuration,
        false,
        error
      );

      if (!clientRes.headersSent && context.retriesLeft > 0) {
        context.retriesLeft--;
        return this.dispatchWithRetry(
          clientReq,
          clientRes,
          bodyBuffer,
          context
        );
      }

      if (!clientRes.headersSent) {
        const totalDuration = Date.now() - context.startTime;
        if (this.metricsCollector) {
          this.metricsCollector.recordRequest({
            requestId: context.requestId,
            method: clientReq.method,
            url: clientReq.url,
            backendId: selectedBackend.id,
            statusCode: 502,
            latencyMs: totalDuration,
            clientIp: context.clientIp,
            retried: context.attemptedBackends.size > 1,
            error: error.message,
          });
        }

        clientRes.writeHead(502, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "X-Request-ID": context.requestId,
        });
        clientRes.end(
          JSON.stringify({
            error: "Bad Gateway",
            message: `Backend ${selectedBackend.id} failed to process request.`,
            details: error.message,
            requestId: context.requestId,
          })
        );
      }
    }
  }

  forwardToBackend(
    backend,
    clientReq,
    clientRes,
    bodyBuffer,
    context,
    backendStartTime
  ) {
    return new Promise((resolve, reject) => {
      const headers = { ...clientReq.headers };
      const existingXff = headers["x-forwarded-for"];
      headers["x-forwarded-for"] = existingXff
        ? `${existingXff}, ${context.clientIp}`
        : context.clientIp;
      headers["x-forwarded-host"] = headers["host"] || "localhost";
      headers["x-forwarded-proto"] = "http";
      headers["x-request-id"] = context.requestId;
      headers["host"] = `${backend.host}:${backend.port}`;

      const options = {
        host: backend.host,
        port: backend.port,
        path: clientReq.url,
        method: clientReq.method,
        headers,
        agent: this.httpAgent,
        timeout: this.requestTimeoutMs,
      };

      const proxyReq = http.request(options, (proxyRes) => {
        const backendDuration = Date.now() - backendStartTime;
        const totalDuration = Date.now() - context.startTime;

        const isSuccess = proxyRes.statusCode < 500;
        this.backendPool.releaseConnection(backend, backendDuration, isSuccess);

        if (this.metricsCollector) {
          this.metricsCollector.recordRequest({
            requestId: context.requestId,
            method: clientReq.method,
            url: clientReq.url,
            backendId: backend.id,
            statusCode: proxyRes.statusCode,
            latencyMs: totalDuration,
            clientIp: context.clientIp,
            retried: context.attemptedBackends.size > 1,
          });
        }

        const resHeaders = { ...proxyRes.headers };
        resHeaders["x-served-by"] = backend.id;
        resHeaders["x-request-id"] = context.requestId;
        resHeaders["access-control-allow-origin"] = "*";

        clientRes.writeHead(proxyRes.statusCode, resHeaders);
        proxyRes.pipe(clientRes);
        proxyRes.on("end", () => resolve());
      });

      proxyReq.on("timeout", () => {
        proxyReq.destroy(
          new Error(
            `Upstream request to ${backend.id} timed out after ${this.requestTimeoutMs}ms`
          )
        );
      });

      proxyReq.on("error", (err) => {
        reject(err);
      });

      if (bodyBuffer) {
        proxyReq.write(bodyBuffer);
        proxyReq.end();
      } else {
        clientReq.pipe(proxyReq);
      }
    });
  }

  readRequestBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", (err) => reject(err));
    });
  }
}

export const ReverseProxy = ProxyController;
