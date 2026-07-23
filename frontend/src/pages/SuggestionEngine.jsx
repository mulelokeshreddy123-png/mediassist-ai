import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

const WEIGHT_KEYS = [
  ['ageBandFit', 'Age-band suitability'], ['preExistingCoverage', 'Pre-existing condition coverage'],
  ['familySizeFit', 'Family size fit'], ['premiumToCoverageRatio', 'Premium-to-coverage ratio'],
  ['budgetFit', 'Budget fit'], ['networkHospitalOverlap', 'Nearby network hospital overlap'],
  ['claimSettlementRatio', 'Claim settlement ratio'], ['waitingPeriodLength', 'Waiting period length'],
  ['subLimitRestrictiveness', 'Sub-limit restrictiveness']
];

const DEFAULTS = { ageBandFit: 12, preExistingCoverage: 15, familySizeFit: 10, premiumToCoverageRatio: 15,
  budgetFit: 12, networkHospitalOverlap: 12, claimSettlementRatio: 12, waitingPeriodLength: 7, subLimitRestrictiveness: 5 };

export default function SuggestionEngine() {
  const [q, setQ] = useState({ age: 35, familySize: 2, budgetCeiling: 20000, policyTypes: [] });
  const [weights, setWeights] = useState(DEFAULTS);
  const [ranked, setRanked] = useState([]);
  const [busy, setBusy] = useState(false);

  function updateWeight(key, val) {
    setWeights((w) => ({ ...w, [key]: Number(val) }));
  }

  async function run() {
    setBusy(true);
    const normalizedWeights = Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, v / 100]));
    try {
      const res = await api.post('/insurance/suggestions', { questionnaire: { ...q, weights: normalizedWeights } });
      setRanked(res.data.ranked);
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Best-Match Suggestion Engine</h1>
        <Link to="/insurance" className="btn-secondary text-sm">Back to Insurance</Link>
      </div>

      <div className="card">
        <h3 className="font-semibold mb-3">Your profile</h3>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <label>Age<input type="number" className="input mt-1" value={q.age} onChange={(e) => setQ({ ...q, age: Number(e.target.value) })} /></label>
          <label>Family size<input type="number" className="input mt-1" value={q.familySize} onChange={(e) => setQ({ ...q, familySize: Number(e.target.value) })} /></label>
          <label>Budget ceiling (premium)<input type="number" className="input mt-1" value={q.budgetCeiling} onChange={(e) => setQ({ ...q, budgetCeiling: Number(e.target.value) })} /></label>
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold mb-3">What matters most to you? <span className="text-xs text-slate-400 font-normal">(adjust weights, re-sorts live)</span></h3>
        <div className="space-y-3">
          {WEIGHT_KEYS.map(([key, label]) => (
            <div key={key} className="flex items-center gap-3">
              <span className="text-sm w-64 shrink-0 text-slate-300">{label}</span>
              <input type="range" min="0" max="30" value={weights[key]} onChange={(e) => updateWeight(key, e.target.value)} className="flex-1 accent-brand-500" />
              <span className="text-xs text-slate-400 w-8 text-right">{weights[key]}</span>
            </div>
          ))}
        </div>
        <button onClick={run} className="btn-primary mt-4" disabled={busy}>{busy ? 'Scoring…' : 'Run suggestion engine'}</button>
      </div>

      {ranked.length > 0 && (
        <div className="card">
          <h3 className="font-semibold mb-3">Ranked results</h3>
          <div className="space-y-3">
            {ranked.map((r, i) => (
              <Link key={r.policyId} to={`/insurance/policy/${r.policyId}`} className="block border border-white/5 rounded-xl p-3 hover:bg-white/5">
                <div className="flex justify-between items-center">
                  <span className="font-medium">#{i + 1} — {r.policy?.insurerName || r.policy?.sourceDocument?.originalFilename || 'Policy'}</span>
                  <span className="text-brand-400 font-semibold">{r.overallScore}%</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
