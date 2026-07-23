import { useEffect, useState } from 'react';
import api from '../services/api';

export default function MedicalRecords() {
  const [records, setRecords] = useState([]);
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [recordType, setRecordType] = useState('lab_report');
  const [criticalFlag, setCriticalFlag] = useState(false);
  const [selected, setSelected] = useState([]);
  const [duration, setDuration] = useState('1h');
  const [scope, setScope] = useState('full');
  const [shareInfo, setShareInfo] = useState(null);

  function load() { api.get('/health/records').then((res) => setRecords(res.data.records)); }
  useEffect(load, []);

  async function upload(e) {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.append('document', file); fd.append('title', title); fd.append('recordType', recordType); fd.append('criticalFlag', criticalFlag);
    await api.post('/health/records', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    setFile(null); setTitle('');
    load();
  }

  function toggle(id) {
    setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
  }

  async function share() {
    const res = await api.post('/sharing', { resourceType: 'medical_record', resourceIds: selected, scope, duration });
    setShareInfo(res.data);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Medical History Vault</h1>

      <form onSubmit={upload} className="card space-y-3">
        <h3 className="font-semibold">Add a record</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <input className="input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className="input" value={recordType} onChange={(e) => setRecordType(e.target.value)}>
            <option value="lab_report">Lab report</option>
            <option value="prescription">Prescription</option>
            <option value="discharge_summary">Discharge summary</option>
            <option value="imaging">Imaging</option>
            <option value="other">Other</option>
          </select>
        </div>
        <input type="file" className="input" onChange={(e) => setFile(e.target.files[0])} />
        <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={criticalFlag} onChange={(e) => setCriticalFlag(e.target.checked)} /> Mark as critical (included in "critical-only" shares)</label>
        <button className="btn-primary">Upload</button>
      </form>

      <div className="card">
        <h3 className="font-semibold mb-3">Your records</h3>
        <div className="space-y-2">
          {records.map((r) => (
            <label key={r._id} className="flex items-center gap-3 border-b border-white/5 pb-2 text-sm">
              <input type="checkbox" checked={selected.includes(r._id)} onChange={() => toggle(r._id)} />
              <span className="flex-1">{r.title || r.recordType}</span>
              {r.criticalFlag && <span className="badge bg-red-500/20 text-red-300">critical</span>}
            </label>
          ))}
          {records.length === 0 && <p className="text-sm text-slate-500">No records uploaded yet.</p>}
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold mb-3">Share selected records</h3>
        <div className="flex flex-wrap gap-2">
          <select className="input w-auto" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="full">Full history</option>
            <option value="critical_only">Critical-only</option>
          </select>
          <select className="input w-auto" value={duration} onChange={(e) => setDuration(e.target.value)}>
            <option value="15m">15 minutes</option>
            <option value="1h">1 hour</option>
            <option value="24h">24 hours</option>
            <option value="7d">7 days</option>
          </select>
          <button className="btn-primary" onClick={share} disabled={!selected.length}>Generate share link</button>
        </div>
        {shareInfo && (
          <div className="mt-4 flex items-center gap-4">
            <img src={shareInfo.qrDataUrl} className="w-32 h-32 bg-white p-2 rounded-lg" alt="QR" />
            <a href={shareInfo.shareUrl} target="_blank" rel="noreferrer" className="text-brand-400 break-all text-sm">{shareInfo.shareUrl}</a>
          </div>
        )}
      </div>
    </div>
  );
}
