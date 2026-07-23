import { useEffect, useState } from 'react';
import api from '../services/api';

const FIELDS = [
  ['sumInsured', 'Sum insured'], ['premium', 'Premium'], ['roomRentLimit', 'Room rent limit'],
  ['coPayPercent', 'Co-pay %'], ['claimSettlementRatio', 'Claim settlement ratio'], ['solvencyRatio', 'Solvency ratio']
];

export default function ComparisonMatrix() {
  const [all, setAll] = useState([]);
  const [selected, setSelected] = useState([]);
  const [matrix, setMatrix] = useState([]);

  useEffect(() => {
    api.get('/insurance/policies').then((res) => setAll(res.data.policies));
  }, []);

  function toggle(id) {
    setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length < 4 ? [...s, id] : s);
  }

  async function compare() {
    const res = await api.post('/insurance/comparison-matrix', { policyIds: selected });
    setMatrix(res.data.policies);
  }

  async function exportPdf() {
    const res = await api.post('/insurance/comparison-matrix/export-pdf', { policyIds: selected }, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = 'mediassist-comparison.pdf'; a.click();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Comparison Matrix</h1>
      <div className="card">
        <h3 className="font-semibold mb-3">Select up to 4 policies</h3>
        <div className="grid sm:grid-cols-2 gap-2">
          {all.map((p) => (
            <label key={p._id} className="flex items-center gap-2 text-sm border border-white/5 rounded-lg px-3 py-2 cursor-pointer">
              <input type="checkbox" checked={selected.includes(p._id)} onChange={() => toggle(p._id)} />
              {p.insurerName || p.sourceDocument?.originalFilename || 'Untitled'}
            </label>
          ))}
        </div>
        <button onClick={compare} className="btn-primary mt-4" disabled={!selected.length}>Compare</button>
      </div>

      {matrix.length > 0 && (
        <div className="card overflow-x-auto">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-semibold">Matrix</h3>
            <button onClick={exportPdf} className="btn-secondary text-sm">Export PDF summary</button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400">
                <th className="pb-2">Field</th>
                {matrix.map((p) => <th key={p._id} className="pb-2 px-3">{p.insurerName || 'Policy'}</th>)}
              </tr>
            </thead>
            <tbody>
              {FIELDS.map(([key, label]) => (
                <tr key={key} className="border-t border-white/5">
                  <td className="py-2 text-slate-400">{label}</td>
                  {matrix.map((p) => {
                    const field = p.extractedFields?.[key];
                    return (
                      <td key={p._id} className="py-2 px-3">
                        {field?.found ? String(field.value) : <span className="text-slate-500 italic">Not found</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
