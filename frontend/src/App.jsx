import { useEffect, useState } from 'react';
import Navbar from './components/Navbar.jsx';
import ChaosBanner from './components/ChaosBanner.jsx';
import MetricsGrid from './components/MetricsGrid.jsx';
import BackendPool from './components/BackendPool.jsx';
import TelemetryLogs from './components/TelemetryLogs.jsx';
import Footer from './components/Footer.jsx';

export default function App() {
  const [algorithm, setAlgorithm] = useState('round-robin');
  const [metrics, setMetrics] = useState(null);
  const [backends, setBackends] = useState([]);
  const [database, setDatabase] = useState({ connected: false, dbName: 'loadpilot' });
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    const evtSource = new EventSource('/api/stream');

    evtSource.onopen = () => {
      setIsConnected(true);
    };

    evtSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setIsConnected(true);
        if (data.algorithm) setAlgorithm(data.algorithm);
        if (data.metrics) setMetrics(data.metrics);
        if (data.backends) setBackends(data.backends);
        if (data.database) setDatabase(data.database);
      } catch (err) {
        console.error('Failed to parse telemetry data', err);
      }
    };

    evtSource.onerror = () => {
      setIsConnected(false);
    };

    return () => {
      evtSource.close();
    };
  }, []);

  const handleAlgorithmChange = async (newAlgo) => {
    setAlgorithm(newAlgo);
    await fetch('/api/algorithm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ algorithm: newAlgo })
    });
  };

  const handleSendSingle = async () => {
    try {
      await fetch('http://localhost:8000/api/users?client=dashboard-test');
    } catch (err) {
      console.error('Test request failed', err);
    }
  };

  const handleBurst = async (count) => {
    await fetch('/api/load/burst', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count })
    });
  };

  const handleToggleCrash = async (serverId, isCrashed) => {
    await fetch('/api/chaos/crash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverId, isCrashed })
    });
  };

  const handleToggleLag = async (serverId, delayMs) => {
    await fetch('/api/chaos/lag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverId, delayMs })
    });
  };

  const handleClearLogs = async () => {
    await fetch('/api/logs', { method: 'DELETE' });
  };

  return (
    <div className="app-layout">
      <Navbar
        algorithm={algorithm}
        onAlgorithmChange={handleAlgorithmChange}
        isConnected={isConnected}
        database={database}
      />

      <main className="main-container">
        <ChaosBanner
          onSendSingle={handleSendSingle}
          onBurst25={() => handleBurst(25)}
          onBurst80={() => handleBurst(80)}
        />

        <MetricsGrid metrics={metrics} />

        <BackendPool
          backends={backends}
          onToggleCrash={handleToggleCrash}
          onToggleLag={handleToggleLag}
        />

        <TelemetryLogs
          logs={metrics?.recentRequests || []}
          persistedCount={metrics?.persistedLogsCount || 0}
          dbConnected={Boolean(database?.connected)}
          onClearLogs={handleClearLogs}
        />
      </main>

      <Footer />
    </div>
  );
}
