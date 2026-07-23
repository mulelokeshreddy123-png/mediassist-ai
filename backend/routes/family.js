const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const Dependent = require('../models/Dependent');
const Policy = require('../models/Policy');
const Enquiry = require('../models/Enquiry');
const ShareLink = require('../models/ShareLink');

// Family Health Vault — manage dependent profiles under one login.
router.get('/dependents', auth, async (req, res, next) => {
  try {
    const dependents = await Dependent.find({ accountId: req.user.id });
    res.json({ dependents });
  } catch (err) { next(err); }
});

router.post('/dependents', auth, async (req, res, next) => {
  try {
    const dependent = await Dependent.create({ ...req.body, accountId: req.user.id });
    res.status(201).json({ dependent });
  } catch (err) { next(err); }
});

router.put('/dependents/:id', auth, async (req, res, next) => {
  try {
    const dependent = await Dependent.findOneAndUpdate(
      { _id: req.params.id, accountId: req.user.id }, req.body, { new: true }
    );
    if (!dependent) return res.status(404).json({ error: 'Dependent not found' });
    res.json({ dependent });
  } catch (err) { next(err); }
});

router.delete('/dependents/:id', auth, async (req, res, next) => {
  try {
    await Dependent.deleteOne({ _id: req.params.id, accountId: req.user.id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Single dashboard view across all dependents: upcoming renewals, expiring
// shares, flagged health trends — without switching profiles.
router.get('/dashboard', auth, async (req, res, next) => {
  try {
    const dependents = await Dependent.find({ accountId: req.user.id });
    const dependentIds = dependents.map((d) => d._id);

    const policies = await Policy.find({
      ownerAccountId: req.user.id,
      $or: [{ dependentId: null }, { dependentId: { $in: dependentIds } }]
    });

    const upcomingRenewals = policies
      .filter((p) => p.renewal?.endDate)
      .map((p) => ({ policyId: p._id, policyName: p.policyName, endDate: p.renewal.endDate, dependentId: p.dependentId }))
      .sort((a, b) => new Date(a.endDate) - new Date(b.endDate));

    const expiringShares = await ShareLink.find({
      ownerAccountId: req.user.id, revoked: false, expiresAt: { $gt: new Date() }
    }).sort({ expiresAt: 1 }).limit(10);

    res.json({
      dependents,
      upcomingRenewals,
      expiringShares,
      // Health trend flags are populated from the wearables/monitoring module.
      flaggedHealthTrends: []
    });
  } catch (err) { next(err); }
});

module.exports = router;
