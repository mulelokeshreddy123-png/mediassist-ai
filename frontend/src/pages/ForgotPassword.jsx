import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    await api.post('/auth/forgot-password', { email });
    setSent(true);
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="card w-full max-w-sm">
        <h1 className="text-xl font-bold mb-1">Reset password</h1>
        <p className="text-sm text-slate-400 mb-6">We'll email you a single-use reset link.</p>
        {sent ? (
          <p className="text-brand-400 text-sm">If that email is registered, a reset link is on its way.</p>
        ) : (
          <form onSubmit={onSubmit}>
            <input className="input mb-4" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <button className="btn-primary w-full">Send reset link</button>
          </form>
        )}
        <div className="text-xs text-slate-400 mt-4 text-center">
          <Link to="/login" className="hover:text-brand-400">Back to login</Link>
        </div>
      </div>
    </div>
  );
}
