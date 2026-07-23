import { useEffect, useState } from 'react';
import api from '../services/api';

export default function FamilyVault() {
  const [dependents, setDependents] = useState([]);
  const [form, setForm] = useState({ name: '', relationship: 'child', dob: '' });

  function load() { api.get('/family/dependents').then((res) => setDependents(res.data.dependents)); }
  useEffect(load, []);

  async function add(e) {
    e.preventDefault();
    await api.post('/family/dependents', form);
    setForm({ name: '', relationship: 'child', dob: '' });
    load();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Family Health Vault</h1>
      <form onSubmit={add} className="card grid sm:grid-cols-4 gap-3 items-end">
        <label className="text-sm text-slate-400">Name<input className="input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <label className="text-sm text-slate-400">Relationship
          <select className="input mt-1" value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })}>
            <option value="spouse">Spouse</option><option value="child">Child</option><option value="parent">Parent</option><option value="other">Other</option>
          </select>
        </label>
        <label className="text-sm text-slate-400">Date of birth<input type="date" className="input mt-1" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} /></label>
        <button className="btn-primary">Add dependent</button>
      </form>

      <div className="grid md:grid-cols-2 gap-4">
        {dependents.map((d) => (
          <div key={d._id} className="card">
            <div className="font-semibold">{d.name}</div>
            <div className="text-xs text-slate-400 capitalize">{d.relationship}{d.dob ? ` · b. ${new Date(d.dob).toLocaleDateString()}` : ''}</div>
          </div>
        ))}
        {dependents.length === 0 && <p className="text-sm text-slate-500">No dependents added yet.</p>}
      </div>
    </div>
  );
}
