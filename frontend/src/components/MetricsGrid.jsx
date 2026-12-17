export default function MetricsGrid({ metrics }) {
  const currentQPS = metrics?.currentQPS ?? 0;
  const avgLatencyMs = metrics?.avgLatencyMs ?? 0;
  const totalRequests = metrics?.totalRequests ?? 0;
  const successfulRequests = metrics?.successfulRequests ?? 0;
  const failedRequests = metrics?.failedRequests ?? 0;
  const retriedRequests = metrics?.retriedRequests ?? 0;

  return (
    <section className="metrics-grid">
      <div className="metric-card">
        <div className="metric-header">
          <span className="metric-title">Throughput (QPS)</span>
          <span className="metric-icon blue">⚡</span>
        </div>
        <div className="metric-value">{currentQPS}</div>
        <div className="metric-sub">Current live requests/sec</div>
      </div>

      <div className="metric-card">
        <div className="metric-header">
          <span className="metric-title">Avg Latency (EWMA)</span>
          <span className="metric-icon purple">⏱️</span>
        </div>
        <div className="metric-value">
          {avgLatencyMs}
          <span className="metric-unit">ms</span>
        </div>
        <div className="metric-sub">Weighted moving average</div>
      </div>

      <div className="metric-card">
        <div className="metric-header">
          <span className="metric-title">Total Handled</span>
          <span className="metric-icon green">📊</span>
        </div>
        <div className="metric-value">{totalRequests.toLocaleString()}</div>
        <div className="metric-sub">
          {successfulRequests.toLocaleString()} ok / {failedRequests.toLocaleString()} failed
        </div>
      </div>

      <div className="metric-card">
        <div className="metric-header">
          <span className="metric-title">Failover Retries</span>
          <span className="metric-icon orange">🛡️</span>
        </div>
        <div className="metric-value">{retriedRequests.toLocaleString()}</div>
        <div className="metric-sub">Saved by automatic rerouting</div>
      </div>
    </section>
  );
}
