const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { findNearbyHospitals } = require('../services/overpassService');
const { triageSymptoms } = require('../services/ragService');
const Policy = require('../models/Policy');

router.get('/hospitals', auth, async (req, res, next) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return res.status(400).json({ error: 'lat and lng query params are required' });
    }

    const hospitals = await findNearbyHospitals(lat, lng);

    // Cross-link to Insurance module: mark which hospitals are in-network for
    // the user's active policy, and attach "why this hospital" reasoning.
    let networkSet = new Set();
    if (req.user.activePolicyId) {
      const policy = await Policy.findById(req.user.activePolicyId);
      networkSet = new Set((policy?.extractedFields?.networkHospitals || []).map((n) => n.toLowerCase()));
    }

    const enriched = hospitals.map((h) => {
      const inNetwork = networkSet.has(h.name.toLowerCase());
      const reasons = [];
      if (inNetwork) reasons.push('In-network for your active policy');
      if (h.emergency) reasons.push('Has emergency/ER capability');
      if (h.distanceKm < 3) reasons.push('Nearest options in your area');
      return {
        ...h,
        inNetwork,
        estimatedErWaitMinutes: estimateWait(h),
        reasons
      };
    });

    res.json({ hospitals: enriched });
  } catch (err) { next(err); }
});

// Placeholder predictive ER wait-time estimator — deterministic heuristic
// until a real feed (hospital-reported load, historical data) is wired in.
// TODO: replace with a live bed/ER-load data source when available.
function estimateWait(hospital) {
  const base = hospital.emergency ? 20 : 45;
  const jitter = (hospital.id.length * 7) % 30;
  return base + jitter;
}

router.post('/symptom-triage', auth, async (req, res, next) => {
  try {
    const { symptoms } = req.body;
    if (!symptoms) return res.status(400).json({ error: 'symptoms is required' });
    const result = await triageSymptoms(symptoms);
    res.json(result);
  } catch (err) { next(err); }
});

module.exports = router;
