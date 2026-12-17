import http from 'node:http';

const LB_PORT = parseInt(process.env.PORT || '8000', 10);
const TOTAL_REQUESTS = parseInt(process.env.REQUESTS || '100', 10);
const CONCURRENCY = parseInt(process.env.CONCURRENCY || '10', 10);

console.log(`\n======================================================`);
console.log(`🚀 LoadPilot Automated Traffic & Stress Generator`);
console.log(`Target: http://localhost:${LB_PORT}`);
console.log(`Total Requests: ${TOTAL_REQUESTS} | Concurrency: ${CONCURRENCY}`);
console.log(`======================================================\n`);

const backendDistribution = {};
let completed = 0;
let successful = 0;
let failed = 0;
const latencies = [];
const startTime = Date.now();

function sendRequest(index) {
  return new Promise((resolve) => {
    const reqStart = Date.now();
    const req = http.get(`http://localhost:${LB_PORT}/api/resource?client_id=${index}`, (res) => {
      let body = '';
      const serverId = res.headers['x-served-by'] || 'unknown';
      const duration = Date.now() - reqStart;

      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        latencies.push(duration);
        completed++;

        if (res.statusCode >= 200 && res.statusCode < 400) {
          successful++;
          backendDistribution[serverId] = (backendDistribution[serverId] || 0) + 1;
        } else {
          failed++;
        }

        process.stdout.write(`\rProgress: [${completed}/${TOTAL_REQUESTS}] requests | Success: ${successful} | Failed: ${failed}`);
        resolve();
      });
    });

    req.on('error', (err) => {
      completed++;
      failed++;
      process.stdout.write(`\rProgress: [${completed}/${TOTAL_REQUESTS}] requests | Success: ${successful} | Failed: ${failed}`);
      resolve();
    });
  });
}

async function runPool() {
  const queue = Array.from({ length: TOTAL_REQUESTS }, (_, i) => i);
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length > 0) {
      const idx = queue.shift();
      await sendRequest(idx);
    }
  });

  await Promise.all(workers);
  const totalDurationSec = (Date.now() - startTime) / 1000;
  const qps = (completed / totalDurationSec).toFixed(1);

  latencies.sort((a, b) => a - b);
  const avg = (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1);
  const p50 = latencies[Math.floor(latencies.length * 0.50)] || 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const p99 = latencies[Math.floor(latencies.length * 0.99)] || 0;

  console.log(`\n\n🎯 Load Test Summary Results:`);
  console.log(`------------------------------------------------------`);
  console.log(`Total Time Taken    : ${totalDurationSec.toFixed(2)}s`);
  console.log(`Throughput          : ${qps} requests/sec (QPS)`);
  console.log(`Success Rate        : ${((successful / completed) * 100).toFixed(1)}%`);
  console.log(`Latency Avg / p50   : ${avg}ms / ${p50}ms`);
  console.log(`Latency p95 / p99   : ${p95}ms / ${p99}ms`);
  console.log(`------------------------------------------------------`);
  console.log(`Backend Server Distribution:`);
  for (const [srv, count] of Object.entries(backendDistribution)) {
    const pct = ((count / successful) * 100).toFixed(1);
    console.log(`  ${srv.padEnd(8)} : ${String(count).padStart(4)} requests (${pct}%)`);
  }
  console.log(`======================================================\n`);
}

runPool();
