import { useEffect, useState } from 'react';
import api from '../services/api';

const TYPES = [
  ['new_quote', 'New policy quote'], ['plan_comparison', 'Plan comparison / advisory session'],
  ['claim_assistance', 'Claim assistance / status'], ['renewal', 'Renewal enquiry'],
  ['portability', 'Portability (switch insurers)'], ['grievance', 'Grievance / complaint'],
  ['rider_addon', 'Rider / add-on enquiry'], ['agent_connect', 'Agent / advisor connect']
];

export default function EnquiryCenter() {
  const [type, setType] = useState('new_quote');
  const [formData, setFormData] = useState({});
  const [enquiries, setEnquiries] = useState([]);

  function load() { api.get('/insurance/enquiries'.replace('insurance/', '')).catch(() => {}); }

  useEffect(() => {
    api.get('/enquiries').then((res) => setEnquiries(res.data.enquiries));
  }, []);

  async function submit(e) {
    e.preventDefault();
    const res = await api.post('/enquiries', { type, formData });
    setEnquiries((prev) => [res.data.enquiry, ...prev]);
    setFormData({});
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Enquiry & Action Center</h1>

      <form onSubmit={submit} className="card space-y-3">
        <label className="text-sm text-slate-400">Enquiry type
          <select className="input mt-1" value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-400">Details
          <textarea className="input mt-1" rows={3} value={formData.notes || ''} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} placeholder="Any specifics relevant to this enquiry type…" />
        </label>
        <button className="btn-primary">Submit enquiry</button>
      </form>

      <div className="card">
        <h3 className="font-semibold mb-3">Your enquiries</h3>
        <div className="space-y-2">
          {enquiries.map((e) => (
            <div key={e._id} className="flex justify-between items-center border-b border-white/5 pb-2 text-sm">
              <div>
                <div className="font-medium">{e.ticketNumber}</div>
                <div className="text-slate-400 capitalize">{e.type.replace(/_/g, ' ')}</div>
              </div>
              <span className="badge bg-white/10">{e.status}</span>
            </div>
          ))}
          {enquiries.length === 0 && <p className="text-sm text-slate-500">No enquiries yet.</p>}
        </div>
      </div>
    </div>
  );
}
