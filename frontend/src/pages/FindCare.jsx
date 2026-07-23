import { useState } from 'react';
import api from '../services/api';

export default function FindCare() {
  const [hospitals, setHospitals] = useState([]);
  const [symptoms, setSymptoms] = useState('');
  const [triage, setTriage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function locate() {
    setLoading(true); setError('');
    if (!navigator.geolocation) {
      setError('Geolocation not supported by this browser.');
      setLoading(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const { latitude, longitude } = pos.coords;
        const res = await api.get('/find-care/hospitals', { params: { lat: latitude, lng: longitude } });
        setHospitals(res.data.hospitals);
      } catch (e) {
        setError(e.response?.data?.error || 'Failed to load hospitals');
      } finally { setLoading(false); }
    }, () => { setError('Location permission denied.'); setLoading(false); });
  }

  async function runTriage(e) {
    e.preventDefault();
    const res = await api.post('/find-care/symptom-triage', { symptoms });
    setTriage(res.data);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Find Care (Live)</h1>

      <div className="card">
        <button onClick={locate} className="btn-primary" disabled={loading}>{loading ? 'Locating…' : 'Use my location'}</button>
        {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
      </div>

      {hospitals.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          {hospitals.map((h) => (
            <div key={h.id} className="card">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold">{h.name}</div>
                  <div className="text-xs text-slate-400">{h.address || 'Address unavailable'}</div>
                </div>
                {h.inNetwork && <span className="badge bg-brand-500/20 text-brand-300">In-network</span>}
              </div>
              <div className="text-sm mt-2 flex gap-4">
                <span>{h.distanceKm} km away</span>
                <span>ER wait ~{h.estimatedErWaitMinutes} min</span>
              </div>
              {h.reasons?.length > 0 && (
                <ul className="text-xs text-slate-400 mt-2 list-disc list-inside">
                  {h.reasons.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              )}
              {h.phone && <a href={`tel:${h.phone}`} className="text-brand-400 text-xs mt-2 inline-block">Call {h.phone}</a>}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3 className="font-semibold mb-2">AI symptom triage</h3>
        <p className="text-xs text-slate-500 mb-3">Routes you to the right specialty + urgency level — never a diagnosis.</p>
        <form onSubmit={runTriage} className="flex gap-2">
          <input className="input" value={symptoms} onChange={(e) => setSymptoms(e.target.value)} placeholder="Describe what you're experiencing…" />
          <button className="btn-primary shrink-0">Triage</button>
        </form>
        {triage && (
          <div className="mt-3 text-sm">
            <span className={`badge mr-2 ${triage.urgency === 'emergency' ? 'bg-red-500/30 text-red-200' : triage.urgency === 'urgent' ? 'bg-yellow-500/20 text-yellow-200' : 'bg-brand-500/20 text-brand-300'}`}>{triage.urgency}</span>
            <span>{triage.specialty}</span>
            {triage.reasoning && <p className="text-slate-400 mt-1">{triage.reasoning}</p>}
            {triage.note && <p className="text-slate-500 italic mt-1">{triage.note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
