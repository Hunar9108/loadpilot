import BackendCard from './BackendCard.jsx';

export default function BackendPool({ backends, onToggleCrash, onToggleLag }) {
  return (
    <section className="section-container">
      <div className="section-header">
        <div>
          <h2>Upstream Backend Pool</h2>
          <p>Active health checks probe every 3s. Circuit breaker auto-trips if 3 consecutive failures occur.</p>
        </div>
        <div className="pool-legend">
          <span className="legend-item">
            <span className="dot dot-healthy" /> Healthy
          </span>
          <span className="legend-item">
            <span className="dot dot-open" /> Circuit OPEN
          </span>
          <span className="legend-item">
            <span className="dot dot-crashed" /> Dead / Crashed
          </span>
        </div>
      </div>

      <div className="backend-cards-grid">
        {backends.map((backend) => (
          <BackendCard
            key={backend.id}
            backend={backend}
            onToggleCrash={onToggleCrash}
            onToggleLag={onToggleLag}
          />
        ))}
      </div>
    </section>
  );
}
