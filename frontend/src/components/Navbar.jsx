export default function Navbar({ algorithm, onAlgorithmChange, isConnected, database }) {
  const dbOnline = Boolean(database?.connected);

  return (
    <header className="navbar">
      <div className="brand">
        <div className="brand-logo">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
          </svg>
        </div>
        <div className="brand-text">
          <h1>
            LoadPilot <span className="badge-l7">L7 Proxy</span>
          </h1>
          <p className="brand-sub">Fault-Tolerant Reverse Proxy &amp; Cluster Controller</p>
        </div>
      </div>

      <div className="header-actions">
        <div className="control-group">
          <label htmlFor="algorithmSelect">Balancing Algorithm</label>
          <select
            id="algorithmSelect"
            className="styled-select"
            value={algorithm}
            onChange={(e) => onAlgorithmChange(e.target.value)}
          >
            <option value="round-robin">Round Robin</option>
            <option value="weighted-round-robin">Weighted Round Robin (Nginx)</option>
            <option value="least-connections">Least Connections</option>
            <option value="latency-based">Latency-Based (EWMA)</option>
            <option value="ip-hash">IP Hash (Sticky Sessions)</option>
          </select>
        </div>

        <div className={`db-indicator ${dbOnline ? 'online' : 'offline'}`} title={database?.error || 'MongoDB Persistence'}>
          <span className="db-dot" />
          <span className="db-label">
            {dbOnline ? `MONGODB: ${database?.dbName || 'loadpilot'}` : 'MONGODB: OFFLINE (RAM)'}
          </span>
        </div>

        <div className={`live-indicator ${isConnected ? '' : 'disconnected'}`}>
          <span className="pulse-dot" />
          <span className="live-label">{isConnected ? 'LIVE STREAM' : 'RECONNECTING'}</span>
        </div>
      </div>
    </header>
  );
}
