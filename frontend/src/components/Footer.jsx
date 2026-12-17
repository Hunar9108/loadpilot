export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-content">
        <div className="footer-item">
          <strong>Architecture:</strong> React 19 + Vite UI, Node.js Native HTTP Streaming (O(1) memory), and MongoDB
          (Mongoose) asynchronous telemetry persistence.
        </div>
        <div className="footer-item">
          <strong>Fault Tolerance:</strong> Active /health probes + Passive ECONNREFUSED/5xx detection with immediate
          retry + Circuit Breaker.
        </div>
        <div className="footer-item">
          <strong>Endpoints:</strong> Proxy on <code>http://localhost:8000</code> | Dashboard on{' '}
          <code>http://localhost:8080</code>
        </div>
      </div>
    </footer>
  );
}
