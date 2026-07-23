import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { getSocket } from '../services/socket';

const POLICY_TYPES = [
  ['individual_health', 'Individual Health'], ['family_floater', 'Family Floater'],
  ['senior_citizen', 'Senior Citizen'], ['critical_illness', 'Critical Illness'],
  ['top_up', 'Top-up'], ['super_top_up', 'Super Top-up'],
  ['group_employer', 'Group / Employer'], ['maternity_rider', 'Maternity Rider'],
  ['personal_accident', 'Personal Accident'], ['term_life', 'Term Life']
];

export default function InsuranceHub() {
  const { user } = useAuth();
  const [policies, setPolicies] = useState([]);
  const [file, setFile] = useState(null);
  const [policyType, setPolicyType] = useState('individual_health');
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');

  function load() {
    api.get('/insurance/policies').then((res) => setPolicies(res.data.policies));
  }

  useEffect(() => {
    load();
    const socket = getSocket(user?.id);
    socket.on('policy-extraction-update', () => load());
    return () => socket.off('policy-extraction-update');
  }, [user]);

  async function onUpload(e) {
    e.preventDefault();
    if (!file) return;
    setUploading(true); setMsg('');
    const formData = new FormData();
    formData.append('document', file);
    formData.append('policyType', policyType);
    try {
      await api.post('/insurance/policies/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      setMsg('Uploaded — extraction running in the background.');
      setFile(null);
      load();
    } catch (err) {
      setMsg(err.response?.data?.error || 'Upload failed');
    } finally { setUploading(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">Insurance AI Analyzer</h1>
          <p className="text-slate-400 text-sm mt-1">Every extracted figure is cited to the exact clause it came from.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/insurance/suggestions" className="btn-secondary text-sm">Suggestion Engine</Link>
          <Link to="/insurance/compare" className="btn-secondary text-sm">Compare Policies</Link>
          <Link to="/insurance/enquiries" className="btn-primary text-sm">Enquiry Center</Link>
        </div>
      </div>

      <form onSubmit={onUpload} className="card">
        <h3 className="font-semibold mb-3">Upload a policy document</h3>
        <div className="grid sm:grid-cols-[1fr_auto_auto] gap-3">
          <input type="file" accept=".pdf,image/*" onChange={(e) => setFile(e.target.files[0])} className="input" />
          <select value={policyType} onChange={(e) => setPolicyType(e.target.value)} className="input">
            {POLICY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn-primary" disabled={uploading || !file}>{uploading ? 'Uploading…' : 'Analyze'}</button>
        </div>
        {msg && <p className="text-sm text-brand-400 mt-2">{msg}</p>}
        <p className="text-xs text-slate-500 mt-2">Scanned/photographed docs go through OCR automatically; text PDFs parse directly.</p>
      </form>

      <div className="grid md:grid-cols-2 gap-4">
        {policies.map((p) => (
          <Link key={p._id} to={`/insurance/policy/${p._id}`} className="card hover:bg-white/5 transition">
            <div className="flex justify-between items-start">
              <div>
                <div className="font-semibold">{p.insurerName || p.sourceDocument?.originalFilename || 'Untitled policy'}</div>
                <div className="text-xs text-slate-400 capitalize mt-1">{p.policyType.replace(/_/g, ' ')}</div>
              </div>
              <StatusBadge status={p.extractionStatus} />
            </div>
          </Link>
        ))}
        {policies.length === 0 && <p className="text-slate-500 text-sm">No policies uploaded yet.</p>}
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    pending: 'bg-slate-500/20 text-slate-300',
    processing: 'bg-yellow-500/20 text-yellow-300',
    completed: 'bg-brand-500/20 text-brand-300',
    failed: 'bg-red-500/20 text-red-300'
  };
  return <span className={`badge ${styles[status] || styles.pending}`}>{status}</span>;
}
