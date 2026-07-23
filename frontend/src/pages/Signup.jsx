import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Signup() {
  const { signup } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await signup(form.name, form.email, form.password);
      nav('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Signup failed');
    } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="card w-full max-w-sm">
        <h1 className="text-xl font-bold mb-1">Create your account</h1>
        <p className="text-sm text-slate-400 mb-6">Start with MediAssist AI</p>
        {error && <div className="text-red-400 text-sm mb-3">{error}</div>}
        <label className="text-xs text-slate-400">Name</label>
        <input className="input mb-3" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <label className="text-xs text-slate-400">Email</label>
        <input className="input mb-3" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <label className="text-xs text-slate-400">Password</label>
        <input className="input mb-4" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating…' : 'Sign up'}</button>
        <div className="text-xs text-slate-400 mt-4 text-center">
          Already have an account? <Link to="/login" className="hover:text-brand-400">Log in</Link>
        </div>
      </form>
    </div>
  );
}
