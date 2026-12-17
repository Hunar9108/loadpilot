export default function TelemetryLogs({ logs, persistedCount = 0, dbConnected = false, onClearLogs }) {
  return (
    <section className="section-container">
      <div className="section-header">
        <div>
          <h2>Live Request Telemetry Stream</h2>
          <p>
            Non-blocking streaming proxy logs with upstream server routing, status codes, and latency.
            {dbConnected ? ` (${persistedCount.toLocaleString()} total stored in MongoDB)` : ''}
          </p>
        </div>
        <div className="logs-header-actions">
          <span className="badge-count">{logs.length} shown</span>
          <button className="btn-clear-logs" onClick={onClearLogs}>
            🗑️ Clear Logs
          </button>
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Method &amp; Path</th>
              <th>Routed Backend</th>
              <th>Status Code</th>
              <th>Latency</th>
              <th>Client IP</th>
              <th>Protection Action</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan="7" className="empty-state">
                  Waiting for incoming traffic on port 8000...
                </td>
              </tr>
            ) : (
              logs.map((log, idx) => {
                let statusClass = 'tag-2xx';
                if (log.statusCode >= 500) statusClass = 'tag-5xx';
                else if (log.statusCode >= 400) statusClass = 'tag-4xx';

                return (
                  <tr key={log.requestId || `${log.timestamp}-${idx}`}>
                    <td>{log.timeFormatted}</td>
                    <td>
                      <span className="tag-method">{log.method}</span> {log.url}
                    </td>
                    <td>
                      <strong style={{ color: '#60A5FA' }}>{log.backendId}</strong>
                    </td>
                    <td>
                      <span className={`tag-status ${statusClass}`}>{log.statusCode}</span>
                    </td>
                    <td>{log.latencyMs}ms</td>
                    <td>{log.clientIp}</td>
                    <td>
                      {log.retried ? (
                        <span className="tag-retry">Automatic Failover Retry</span>
                      ) : log.statusCode === 429 ? (
                        'Rate Limited'
                      ) : (
                        'Normal Stream'
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
