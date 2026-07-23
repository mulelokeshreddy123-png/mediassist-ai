const express = require('express');
const router = express.Router();
const { auth, optionalAuth } = require('../middleware/auth');
const { createShareLink, resolveShareLink, revokeShareLink } = require('../services/sharingService');
const ShareLink = require('../models/ShareLink');
const HealthRecord = require('../models/HealthRecord');
const Policy = require('../models/Policy');
const { verifyChain } = require('../services/auditChain');

// Create a share link for medical records (module 4) or policy docs/reports —
// same underlying service as insurance.js's /policies/:id/share.
router.post('/', auth, async (req, res, next) => {
  try {
    const { resourceType, resourceIds, scope, duration, singleUse } = req.body;
    const { link, shareUrl, qrDataUrl } = await createShareLink({
      ownerAccountId: req.user.id, resourceType, resourceIds, scope, duration, singleUse
    });
    res.status(201).json({ link, shareUrl, qrDataUrl });
  } catch (err) { next(err); }
});

router.get('/', auth, async (req, res, next) => {
  try {
    const links = await ShareLink.find({ ownerAccountId: req.user.id }).sort({ createdAt: -1 });
    res.json({ links });
  } catch (err) { next(err); }
});

router.post('/:id/revoke', auth, async (req, res, next) => {
  try {
    const link = await revokeShareLink(req.params.id, req.user.id);
    res.json({ link });
  } catch (err) { next(err); }
});

// Public, read-only, no-login recipient view. Resolves a token, enforces
// expiry/single-use/revocation, and returns only the scoped data.
router.get('/public/:token', optionalAuth, async (req, res, next) => {
  try {
    const { link, error } = await resolveShareLink(req.params.token, {
      ip: req.ip, userAgent: req.headers['user-agent']
    });
    if (error) return res.status(410).json({ error });

    let data;
    if (link.resourceType === 'medical_record') {
      const query = { _id: { $in: link.resourceIds } };
      if (link.scope === 'critical_only') query.criticalFlag = true;
      data = await HealthRecord.find(query).select('-ocrText -storageKey');
    } else {
      data = await Policy.find({ _id: { $in: link.resourceIds } }).select('-sourceDocument.storageKey');
    }

    res.json({
      resourceType: link.resourceType,
      scope: link.scope,
      expiresAt: link.expiresAt,
      data
    });
  } catch (err) { next(err); }
});

// Live "who's viewing / has viewed" feed data (owner-only) — paired with the
// WebSocket 'viewer-activity' event emitted from sharingService.
router.get('/:id/views', auth, async (req, res, next) => {
  try {
    const link = await ShareLink.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    res.json({ views: link.views, active: link.isActive() });
  } catch (err) { next(err); }
});

// Audit trail integrity check for a given resource.
router.get('/audit/verify', auth, async (req, res, next) => {
  try {
    const result = await verifyChain();
    res.json(result);
  } catch (err) { next(err); }
});

module.exports = router;
