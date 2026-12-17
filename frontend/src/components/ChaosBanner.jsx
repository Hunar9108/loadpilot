export default function ChaosBanner({ onSendSingle, onBurst25, onBurst80 }) {
  return (
    <section className="banner-controls">
      <div className="banner-title">
        <h3>Simulation &amp; Placement Demo Suite</h3>
        <p>Fire traffic, inject server crashes or network lag, and watch automatic failover in action.</p>
      </div>

      <div className="traffic-buttons">
        <button className="btn btn-secondary" onClick={onSendSingle}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
          Send Single Request
        </button>

        <button className="btn btn-primary" onClick={onBurst25}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          Traffic Burst (25 reqs)
        </button>

        <button className="btn btn-danger" onClick={onBurst80}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
          </svg>
          Stress Spike (80 reqs)
        </button>
      </div>
    </section>
  );
}
