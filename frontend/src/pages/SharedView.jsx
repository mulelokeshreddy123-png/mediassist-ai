import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';

export default function SharedView() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(null);

  useEffect(() => {
    axios.get(`/api/sharing/public/${token}`).then((res) => setData(res.data))
      .catch((e) => setError(e.response?.data?.error || 'This link is no longer valid.'));
  }, [token]);

  useEffect(() => {
    if (!data?.expiresAt) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.floor((new Date(data.expiresAt) - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [data]);

  if (error) return <div className="min-h-screen flex items-center justify-center text-red-400">{error}</div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center text-slate-400">Loading…</div>;

  return (
    <div className="min-h-screen p-6 max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-2xl">🩺</span>
        <span className="font-bold">MediAssist AI — Shared View</span>
      </div>
      <p className="text-xs text-slate-400 mb-6">
        Read-only · No login required · Expires in {secondsLeft != null ? `${secondsLeft}s` : '…'}
      </p>

      <div className="space-y-3">
        {data.data.map((item) => (
          <div key={item._id} className="card">
            <div className="font-semibold">{item.title || item.policyName || item.insurerName || 'Record'}</div>
            <div className="text-xs text-slate-400 capitalize">{item.recordType || item.policyType}</div>
          </div>
        ))}
        {data.data.length === 0 && <p className="text-slate-500 text-sm">No items in this share.</p>}
      </div>
    </div>
  );
}
