import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';

export default function PolicyDetail() {
  const { id } = useParams();
  const [policy, setPolicy] = useState(null);
  const [flags, setFlags] = useState([]);
  const [sim, setSim] = useState({ days: 3, dailyRoomCost: 5000, totalBillEstimate: 150000 });
  const [simResult, setSimResult] = useState(null);
  const [shareInfo, setShareInfo] = useState(null);
  const [duration, setDuration] = useState('1h');
  const [explain, setExplain] = useState({});

  useEffect(() => {
    api.get(`/insurance/policies/${id}`).then((res) => setPolicy(res.data.policy));
    api.get(`/insurance/policies/${id}/red-flags`).then((res) => setFlags(res.data.flags)).catch(() => {});
  }, [id]);

  async function runSimulation() {
    const res = await api.post(`/insurance/policies/${id}/simulate`, sim);
    setSimResult(res.data);
  }

  async function createShare() {
    const res = await api.post(`/insurance/policies/${id}/share`, { duration });
    setShareInfo(res.data);
  }

  async function explainField(key, field) {
    if (!field?.found) return;
    const res = await api.post(`/insurance/policies/${id}/explain-clause`, {
      clauseText: field.citation?.quote || String(field.value),
      citation: field.citation
    });
    setExplain((e) => ({ ...e, [key]: res.data.explanation }));
  }

  if (!policy) return <div className="text-slate-400">Loading…</div>;
  const f = policy.extractedFields || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{policy.insurerName || policy.sourceDocument?.originalFilename}</h1>
        <p className="text-slate-400 text-sm capitalize">{policy.policyType.replace(/_/g, ' ')} · status: {policy.extractionStatus}</p>
      </div>

      {flags.length > 0 && (
        <div className="card border-red-500/30 bg-red-500/5 space-y-2">
          <h3 className="font-semibold text-red-300">Red flags</h3>
          {flags.map((fl, i) => (
            <div key={i} className="text-sm">
              <span className={`badge mr-2 ${fl.severity === 'high' ? 'bg-red-500/30 text-red-200' : fl.severity === 'medium' ? 'bg-yellow-500/20 text-yellow-200' : 'bg-slate-500/20 text-slate-300'}`}>{fl.severity}</span>
              {fl.message}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3 className="font-semibold mb-3">Extracted fields</h3>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <CitedRow label="Sum insured" field={f.sumInsured} onExplain={() => explainField('sumInsured', f.sumInsured)} explanation={explain.sumInsured} />
          <CitedRow label="Premium" field={f.premium} onExplain={() => explainField('premium', f.premium)} explanation={explain.premium} />
          <CitedRow label="Room rent limit" field={f.roomRentLimit} onExplain={() => explainField('roomRentLimit', f.roomRentLimit)} explanation={explain.roomRentLimit} />
          <CitedRow label="Co-pay %" field={f.coPayPercent} onExplain={() => explainField('coPayPercent', f.coPayPercent)} explanation={explain.coPayPercent} />
          <CitedRow label="Claim settlement ratio" field={f.claimSettlementRatio} onExplain={() => explainField('claimSettlementRatio', f.claimSettlementRatio)} explanation={explain.claimSettlementRatio} />
          <CitedRow label="Solvency ratio" field={f.solvencyRatio} onExplain={() => explainField('solvencyRatio', f.solvencyRatio)} explanation={explain.solvencyRatio} />
          <CitedRow label="Initial waiting period" field={f.waitingPeriods?.initial} onExplain={() => explainField('wpInitial', f.waitingPeriods?.initial)} explanation={explain.wpInitial} />
          <CitedRow label="Pre-existing condition wait" field={f.waitingPeriods?.preExistingCondition} onExplain={() => explainField('wpPED', f.waitingPeriods?.preExistingCondition)} explanation={explain.wpPED} />
          <CitedRow label="Free-look period (days)" field={f.freeLookPeriodDays} onExplain={() => explainField('freeLook', f.freeLookPeriodDays)} explanation={explain.freeLook} />
          <CitedRow label="Portability terms" field={f.portabilityTerms} onExplain={() => explainField('portability', f.portabilityTerms)} explanation={explain.portability} />
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold mb-3">Scenario simulator</h3>
        <p className="text-xs text-slate-500 mb-3">"If I'm hospitalized for X days, what would I actually pay?" — runs real sub-limit/co-pay math, cited clause by clause.</p>
        <div className="grid sm:grid-cols-4 gap-3">
          <NumberInput label="Days" value={sim.days} onChange={(v) => setSim({ ...sim, days: v })} />
          <NumberInput label="Daily room cost" value={sim.dailyRoomCost} onChange={(v) => setSim({ ...sim, dailyRoomCost: v })} />
          <NumberInput label="Total bill estimate" value={sim.totalBillEstimate} onChange={(v) => setSim({ ...sim, totalBillEstimate: v })} />
          <button onClick={runSimulation} className="btn-primary self-end">Simulate</button>
        </div>
        {simResult && (
          <div className="mt-4 text-sm space-y-1">
            <p>Estimated payout: <b className="text-brand-400">{simResult.estimatedPayout}</b></p>
            <p>Estimated out-of-pocket: <b className="text-red-300">{simResult.estimatedOutOfPocket}</b></p>
            <ul className="list-disc list-inside text-slate-400 mt-2">
              {simResult.notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="font-semibold mb-3">Share this policy (time-limited, revocable)</h3>
        <div className="flex gap-2 items-center">
          <select value={duration} onChange={(e) => setDuration(e.target.value)} className="input w-auto">
            <option value="15m">15 minutes</option>
            <option value="1h">1 hour</option>
            <option value="24h">24 hours</option>
            <option value="7d">7 days</option>
          </select>
          <button onClick={createShare} className="btn-primary">Generate link + QR</button>
        </div>
        {shareInfo && (
          <div className="mt-4 flex items-center gap-4">
            <img src={shareInfo.qrDataUrl} alt="QR code" className="w-32 h-32 bg-white p-2 rounded-lg" />
            <div className="text-sm">
              <p className="text-slate-400">Read-only, no login required.</p>
              <a href={shareInfo.shareUrl} className="text-brand-400 break-all" target="_blank" rel="noreferrer">{shareInfo.shareUrl}</a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CitedRow({ label, field, onExplain, explanation }) {
  if (!field) return null;
  return (
    <div className="border-b border-white/5 pb-2">
      <div className="flex justify-between items-start">
        <span className="text-slate-400">{label}</span>
        {field.found ? (
          <span className="text-right">
            <span className="font-medium">{String(field.value)}</span>
            {field.citation && (
              <sup className="text-brand-400 ml-1 cursor-help" title={`p.${field.citation.page} ${field.citation.section || ''} — "${field.citation.quote || ''}"`}>[cite]</sup>
            )}
          </span>
        ) : (
          <span className="text-slate-500 italic">Not found in document</span>
        )}
      </div>
      {field.found && (
        <button onClick={onExplain} className="text-xs text-brand-400 mt-1 hover:underline">Explain simply</button>
      )}
      {explanation && <p className="text-xs text-slate-400 mt-1 bg-white/5 rounded p-2">{explanation}</p>}
    </div>
  );
}

function NumberInput({ label, value, onChange }) {
  return (
    <label className="text-xs text-slate-400">
      {label}
      <input type="number" className="input mt-1" value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
