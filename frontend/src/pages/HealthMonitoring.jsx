import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../services/api';

const METRICS = ['resting_heart_rate', 'steps', 'sleep_minutes', 'spo2', 'weight_kg'];

export default function HealthMonitoring() {
  const [metric, setMetric] = useState('resting_heart_rate');
  const [readings, setReadings] = useState([]);
  const [trend, setTrend] = useState(null);

  useEffect(() => {
    api.get(`/health/wearables/trends/${metric}`).then((res) => {
      setReadings([...res.data.readings].reverse());
      setTrend(res.data.trend);
    });
  }, [metric]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Continuous Health Monitoring</h1>
      <p className="text-slate-400 text-sm">
        Wearable OAuth (Google Fit / Fitbit / Apple HealthKit) needs client credentials in <code>.env</code> before live sync works —
        readings can be pushed manually via the API for testing until then.
      </p>

      <div className="flex gap-2">
        {METRICS.map((m) => (
          <button key={m} onClick={() => setMetric(m)} className={`btn-secondary text-xs ${metric === m ? 'bg-brand-500 text-ink-900' : ''}`}>{m.replace(/_/g, ' ')}</button>
        ))}
      </div>

      {trend && (
        <div className="card">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold">{trend.message}</h3>
            {trend.anomaly && <span className="badge bg-yellow-500/20 text-yellow-200">Flagged</span>}
          </div>
          {trend.suggestion && <p className="text-sm text-slate-400 mt-1">{trend.suggestion}</p>}
        </div>
      )}

      <div className="card h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={readings}>
            <XAxis dataKey="recordedAt" tickFormatter={(v) => new Date(v).toLocaleDateString()} stroke="#94a3b8" fontSize={12} />
            <YAxis stroke="#94a3b8" fontSize={12} />
            <Tooltip labelFormatter={(v) => new Date(v).toLocaleString()} />
            <Line type="monotone" dataKey="value" stroke="#1aab74" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
