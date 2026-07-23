// Factor-weighted "Best Match" scoring across a user's own policies and a
// comparison pool. Weights are user-adjustable and re-sort live.

const DEFAULT_WEIGHTS = {
  ageBandFit: 0.12,
  preExistingCoverage: 0.15,
  familySizeFit: 0.10,
  premiumToCoverageRatio: 0.15,
  budgetFit: 0.12,
  networkHospitalOverlap: 0.12,
  claimSettlementRatio: 0.12,
  waitingPeriodLength: 0.07,
  subLimitRestrictiveness: 0.05
};

function clamp01(n) { return Math.max(0, Math.min(1, n)); }

// Each sub-score function returns 0..1 where 1 = best fit. Missing/"not found"
// data scores neutrally (0.5) rather than being penalized or invented.
function scorePolicy(policy, questionnaire, nearbyHospitalNames = []) {
  const f = policy.extractedFields || {};

  const ageBandFit = ageBandScore(policy.policyType, questionnaire.age);
  const preExistingCoverage = f.waitingPeriods?.preExistingCondition?.found
    ? clamp01(1 - Math.min(Number(f.waitingPeriods.preExistingCondition.value) || 0, 48) / 48)
    : 0.5;
  const familySizeFit = familySizeScore(policy.policyType, questionnaire.familySize);
  const premiumToCoverageRatio = ratioScore(f.premium, f.sumInsured);
  const budgetFit = f.premium?.found && questionnaire.budgetCeiling
    ? clamp01(1 - Math.max(0, (Number(f.premium.value) - questionnaire.budgetCeiling)) / questionnaire.budgetCeiling)
    : 0.5;
  const networkHospitalOverlap = overlapScore(f.networkHospitals, nearbyHospitalNames);
  const claimSettlementRatio = f.claimSettlementRatio?.found
    ? clamp01(Number(f.claimSettlementRatio.value) / 100)
    : 0.5;
  const waitingPeriodLength = f.waitingPeriods?.initial?.found
    ? clamp01(1 - Math.min(Number(f.waitingPeriods.initial.value) || 0, 24) / 24)
    : 0.5;
  const subLimitRestrictiveness = (f.subLimits && f.subLimits.length)
    ? clamp01(1 - Math.min(f.subLimits.length, 10) / 10)
    : 0.5;

  const scores = {
    ageBandFit, preExistingCoverage, familySizeFit, premiumToCoverageRatio,
    budgetFit, networkHospitalOverlap, claimSettlementRatio, waitingPeriodLength,
    subLimitRestrictiveness
  };

  const weights = { ...DEFAULT_WEIGHTS, ...(questionnaire.weights || {}) };
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const weighted = Object.entries(scores).reduce(
    (sum, [key, val]) => sum + val * (weights[key] ?? 0), 0
  );

  return {
    policyId: policy._id,
    overallScore: Number(((weighted / totalWeight) * 100).toFixed(1)),
    breakdown: scores
  };
}

function ageBandScore(policyType, age) {
  if (policyType === 'senior_citizen') return age >= 60 ? 1 : 0.3;
  if (policyType === 'individual_health' && age < 60) return 1;
  return 0.6;
}
function familySizeScore(policyType, familySize) {
  if (policyType === 'family_floater' && familySize > 1) return 1;
  if (policyType === 'individual_health' && familySize === 1) return 1;
  return 0.5;
}
function ratioScore(premium, sumInsured) {
  if (!premium?.found || !sumInsured?.found || !Number(premium.value)) return 0.5;
  const ratio = Number(sumInsured.value) / Number(premium.value);
  return clamp01(ratio / 200); // heuristic normalization
}
function overlapScore(networkHospitals = [], nearbyNames = []) {
  if (!networkHospitals?.length || !nearbyNames?.length) return 0.5;
  const set = new Set(networkHospitals.map((n) => n.toLowerCase()));
  const overlap = nearbyNames.filter((n) => set.has(n.toLowerCase())).length;
  return clamp01(overlap / Math.min(nearbyNames.length, 5));
}

function rankPolicies(policies, questionnaire, nearbyHospitalNames) {
  return policies
    .map((p) => ({ policy: p, ...scorePolicy(p, questionnaire, nearbyHospitalNames) }))
    .sort((a, b) => b.overallScore - a.overallScore);
}

// Scenario simulator: "hospitalized for X days for Y condition — real out-of-pocket cost"
function simulateOutOfPocket(policy, { days, dailyRoomCost, totalBillEstimate }) {
  const f = policy.extractedFields || {};
  const notes = [];
  let payout = totalBillEstimate;
  let outOfPocket = 0;

  if (f.roomRentLimit?.found) {
    const limit = Number(f.roomRentLimit.value);
    if (dailyRoomCost > limit) {
      const excessPerDay = dailyRoomCost - limit;
      const proportionateCut = totalBillEstimate * (excessPerDay / dailyRoomCost);
      outOfPocket += proportionateCut;
      notes.push(`Room rent exceeds the ${limit}/day sub-limit — proportionate deduction clause applies (cited: room rent limit).`);
    }
  } else {
    notes.push('Room rent limit not found in document — cannot fully simulate proportionate deduction.');
  }

  if (f.coPayPercent?.found) {
    const coPay = totalBillEstimate * (Number(f.coPayPercent.value) / 100);
    outOfPocket += coPay;
    notes.push(`Co-pay of ${f.coPayPercent.value}% applies (cited: co-pay clause).`);
  }

  const sumInsured = f.sumInsured?.found ? Number(f.sumInsured.value) : null;
  if (sumInsured && totalBillEstimate > sumInsured) {
    outOfPocket += (totalBillEstimate - sumInsured);
    notes.push(`Bill exceeds sum insured of ${sumInsured} — excess is fully out-of-pocket.`);
  }

  return {
    totalBillEstimate,
    estimatedOutOfPocket: Number(outOfPocket.toFixed(2)),
    estimatedPayout: Number((totalBillEstimate - outOfPocket).toFixed(2)),
    notes
  };
}

module.exports = { rankPolicies, scorePolicy, simulateOutOfPocket, DEFAULT_WEIGHTS };
