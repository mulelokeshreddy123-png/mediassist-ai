const express = require('express');
const multer = require('multer');
const router = express.Router();
const { auth } = require('../middleware/auth');
const HealthRecord = require('../models/HealthRecord');
const WearableReading = require('../models/WearableReading');
const { saveEncryptedFile } = require('../services/storageService');
const { extractText } = require('../services/ocrService');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// ---------- Medical records ----------
router.post('/records', auth, upload.single('document'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'document file is required' });
    const { recordType, title, dependentId, criticalFlag, recordDate } = req.body;
    const storageKey = await saveEncryptedFile(req.file.buffer, req.file.originalname);

    let ocrText = '';
    try { ocrText = await extractText(req.file.buffer, req.file.mimetype); } catch (_) { /* non-fatal */ }

    const record = await HealthRecord.create({
      accountId: req.user.id,
      dependentId: dependentId || null,
      recordType, title, storageKey,
      mimeType: req.file.mimetype,
      ocrText,
      criticalFlag: criticalFlag === 'true' || criticalFlag === true,
      recordDate: recordDate ? new Date(recordDate) : undefined
    });
    res.status(201).json({ record });
  } catch (err) { next(err); }
});

router.get('/records', auth, async (req, res, next) => {
  try {
    const records = await HealthRecord.find({ accountId: req.user.id }).select('-ocrText').sort({ createdAt: -1 });
    res.json({ records });
  } catch (err) { next(err); }
});

// ---------- Wearables / Continuous Monitoring ----------
// TODO: real OAuth flows for Google Fit / Fitbit / Apple HealthKit need
// GOOGLE_FIT_CLIENT_ID / FITBIT_CLIENT_ID etc. in .env. Until then, readings
// can be pushed directly via /health/wearables/readings for testing.
router.post('/wearables/readings', auth, async (req, res, next) => {
  try {
    const { source, metric, value, recordedAt } = req.body;
    const reading = await WearableReading.create({
      accountId: req.user.id, source, metric, value, recordedAt: recordedAt || new Date()
    });
    res.status(201).json({ reading });
  } catch (err) { next(err); }
});

router.get('/wearables/trends/:metric', auth, async (req, res, next) => {
  try {
    const readings = await WearableReading.find({
      accountId: req.user.id, metric: req.params.metric
    }).sort({ recordedAt: -1 }).limit(60);

    const trend = computeTrendCard(readings, req.params.metric);
    res.json({ readings, trend });
  } catch (err) { next(err); }
});

// "resting heart rate up 8% this week" style trend card + anomaly flag.
function computeTrendCard(readings, metric) {
  if (readings.length < 2) return { metric, message: 'Not enough data yet.', anomaly: false };

  const recent = readings.slice(0, 7);
  const prior = readings.slice(7, 14);
  const avg = (arr) => arr.reduce((s, r) => s + r.value, 0) / (arr.length || 1);

  const recentAvg = avg(recent);
  const priorAvg = avg(prior.length ? prior : recent);
  const pctChange = priorAvg ? ((recentAvg - priorAvg) / priorAvg) * 100 : 0;

  const anomaly = metric === 'resting_heart_rate' && Math.abs(pctChange) > 7;

  return {
    metric,
    recentAvg: Number(recentAvg.toFixed(1)),
    pctChange: Number(pctChange.toFixed(1)),
    message: `${metric.replace(/_/g, ' ')} ${pctChange >= 0 ? 'up' : 'down'} ${Math.abs(pctChange).toFixed(0)}% vs prior week`,
    anomaly,
    suggestion: anomaly ? 'This shift is worth reviewing with a healthcare professional — not a diagnosis, just a flag.' : null
  };
}

module.exports = router;
