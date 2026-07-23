import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

export default function Dashboard() {
  const [dash, setDash] = useState(null);

  useEffect(() => {
    api.get('/family/dashboard').then((res) => setDash(res.data)).catch(() => setDash({}));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Your health & insurance, at a glance</h1>
        <p className="text-slate-400 text-sm mt-1">Everything below spans your whole Family Health Vault.</p>
      </div>

      <Link to="/insurance" className="block card border-brand-500/40 bg-gradient-to-br from-brand-900/40 to-ink-800 hover:from-brand-900/60 transition">
        <div className="flex items-center justify-between">
          <div>
            <div className="badge bg-brand-500/20 text-brand-300 mb-2">Flagship</div>
            <h2 className="text-lg font-semibold">Insurance AI Analyzer</h2>
            <p className="text-sm text-slate-400 mt-1">Upload a policy, get cited extractions, and find your real best-fit plan.</p>
          </div>
          <span className="text-3xl">🛡️</span>
        </div>
      </Link>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="card">
          <h3 className="font-semibold mb-3">Upcoming renewals</h3>
          {dash?.upcomingRenewals?.length ? (
            <ul className="space-y-2 text-sm">
              {dash.upcomingRenewals.map((r) => (
                <li key={r.policyId} className="flex justify-between border-b border-white/5 pb-2">
                  <span>{r.policyName || 'Untitled policy'}</span>
                  <span className="text-slate-400">{new Date(r.endDate).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No upcoming renewals tracked yet.</p>}
        </div>

        <div className="card">
          <h3 className="font-semibold mb-3">Active share links</h3>
          {dash?.expiringShares?.length ? (
            <ul className="space-y-2 text-sm">
              {dash.expiringShares.map((s) => (
                <li key={s._id} className="flex justify-between border-b border-white/5 pb-2">
                  <span className="capitalize">{s.resourceType.replace('_', ' ')}</span>
                  <span className="text-slate-400">expires {new Date(s.expiresAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No active share links.</p>}
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Link to="/find-care" className="card hover:bg-white/5 transition">
          <span className="text-2xl">🏥</span>
          <h3 className="font-semibold mt-2">Find Care</h3>
          <p className="text-xs text-slate-400 mt-1">Nearby hospitals, live triage, in-network check.</p>
        </Link>
        <Link to="/records" className="card hover:bg-white/5 transition">
          <span className="text-2xl">📁</span>
          <h3 className="font-semibold mt-2">Medical Records</h3>
          <p className="text-xs text-slate-400 mt-1">Secure vault, time-limited sharing.</p>
        </Link>
        <Link to="/monitoring" className="card hover:bg-white/5 transition">
          <span className="text-2xl">📈</span>
          <h3 className="font-semibold mt-2">Monitoring</h3>
          <p className="text-xs text-slate-400 mt-1">Wearable trends & anomaly flags.</p>
        </Link>
      </div>
    </div>
  );
}
