import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('demo@mediassist.ai');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await login(email, password);
      nav('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="card w-full max-w-sm">
        <h1 className="text-xl font-bold mb-1">Welcome back</h1>
        <p className="text-sm text-slate-400 mb-6">Log in to MediAssist AI</p>
        {error && <div className="text-red-400 text-sm mb-3">{error}</div>}
        <label className="text-xs text-slate-400">Email</label>
        <input className="input mb-3" value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        <label className="text-xs text-slate-400">Password</label>
        <input className="input mb-4" value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Log in'}</button>
        <div className="text-xs text-slate-400 mt-4 flex justify-between">
          <Link to="/forgot-password" className="hover:text-brand-400">Forgot password?</Link>
          <Link to="/signup" className="hover:text-brand-400">Create account</Link>
        </div>
        <p className="text-[11px] text-slate-500 mt-4">Seed demo account: demo@mediassist.ai / DemoPass123! (run `npm run seed` in /backend)</p>
      </form>
    </div>
  );
}
