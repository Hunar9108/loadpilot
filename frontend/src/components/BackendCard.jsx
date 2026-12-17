export default function BackendCard({ backend, onToggleCrash, onToggleLag }) {
  const isCrashed = backend.isSimulatedCrashed || !backend.isAlive;
  const isBreakerOpen = backend.circuitState === 'OPEN';
  const isHalfOpen = backend.circuitState === 'HALF_OPEN';

  let statusPillClass = 'status-healthy';
  let statusText = 'HEALTHY';

  if (isCrashed) {
    statusPillClass = 'status-dead';
    statusText = 'DEAD / OFFLINE';
  } else if (isBreakerOpen) {
    statusPillClass = 'status-breaker-open';
    statusText = 'CIRCUIT OPEN';
  } else if (isHalfOpen) {
    statusPillClass = 'status-breaker-open';
    statusText = 'HALF-OPEN (TRIAL)';
  }

  return (
    <div
      className={`backend-card ${isCrashed ? 'card-dead' : ''} ${
        backend.activeConnections > 0 ? 'active-receiving' : ''
      }`}
    >
      <div className="card-top">
        <div className="card-title-group">
          <span className="server-id">{backend.id}</span>
          <span className="server-port">:{backend.port}</span>
        </div>
        <span className={`status-pill ${statusPillClass}`}>{statusText}</span>
      </div>

      <div className="card-stats">
        <div className="card-stat-item">
          <span className="stat-label">Weight</span>
          <span className="stat-val">{backend.weight}x</span>
        </div>
        <div className="card-stat-item">
          <span className="stat-label">Active Conns</span>
          <span
            className="stat-val"
            style={{ color: backend.activeConnections > 0 ? '#60A5FA' : 'inherit' }}
          >
            {backend.activeConnections}
          </span>
        </div>
        <div className="card-stat-item">
          <span className="stat-label">Handled</span>
          <span className="stat-val">{backend.totalRequests}</span>
        </div>
        <div className="card-stat-item">
          <span className="stat-label">Latency (EWMA)</span>
          <span className="stat-val">{backend.avgResponseTimeMs}ms</span>
        </div>
      </div>

      <div className="card-actions">
        <button
          className={`btn-card ${isCrashed ? 'revive' : 'danger'}`}
          onClick={() => onToggleCrash(backend.id, !isCrashed)}
        >
          {isCrashed ? '🟢 Revive Node' : '💥 Crash Node'}
        </button>
        <button
          className="btn-card"
          onClick={() => onToggleLag(backend.id, backend.artificialDelayMs > 0 ? 0 : 500)}
        >
          {backend.artificialDelayMs > 0 ? '⚡ Remove Lag' : '🐢 Add 500ms Lag'}
        </button>
      </div>
    </div>
  );
}
