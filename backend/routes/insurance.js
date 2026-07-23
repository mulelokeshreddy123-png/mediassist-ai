const express = require('express');
const multer = require('multer');
const router = express.Router();
const { auth } = require('../middleware/auth');
const Policy = require('../models/Policy');
const { extractText } = require('../services/ocrService');
const { extractPolicyFields, explainClauseSimply } = require('../services/ragService');
const { upsertPolicyChunks } = require('../services/vectorStore');
const { rankPolicies, simulateOutOfPocket } = require('../services/suggestionEngine');
const { findNearbyHospitals } = require('../services/overpassService');
const { saveEncryptedFile, readDecryptedFile } = require('../services/storageService');
const { buildComparisonSummaryPDF } = require('../services/pdfService');
const { createShareLink } = require('../services/sharingService');
const { emitToUser } = require('../services/socketRegistry');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// ---------- Intake & Extraction ----------
router.post('/policies/upload', auth, upload.single('document'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'document file is required' });
    const { policyType, dependentId } = req.body;
    if (!policyType) return res.status(400).json({ error: 'policyType is required' });

    const storageKey = await saveEncryptedFile(req.file.buffer, req.file.originalname);

    const policy = await Policy.create({
      ownerAccountId: req.user.id,
      dependentId: dependentId || null,
      policyType,
      sourceDocument: {
        storageKey,
        originalFilename: req.file.originalname,
        mimeType: req.file.mimetype,
        ocrUsed: req.file.mimetype.startsWith('image/')
      },
      extractionStatus: 'pending'
    });

    // Kick off extraction asynchronously; client polls or listens on WebSocket.
    runExtraction(policy._id).catch((e) => console.error('[extraction] failed', e));

    res.status(202).json({ policy, message: 'Uploaded — extraction started.' });
  } catch (err) { next(err); }
});

async function runExtraction(policyId) {
  const policy = await Policy.findById(policyId);
  policy.extractionStatus = 'processing';
  await policy.save();
  emitToUser(policy.ownerAccountId, 'policy-extraction-update', { policyId, status: 'processing' });

  try {
    const buffer = await readDecryptedFile(policy.sourceDocument.storageKey);
    const text = await extractText(buffer, policy.sourceDocument.mimeType);
    const result = await extractPolicyFields(text);

    policy.extractedFields = result.fields;
    policy.extractionModel = result.stub ? 'stub (no LLM_API_KEY set)' : result.model;
    policy.extractionStatus = 'completed';
    await policy.save();

    // RAG indexing: chunk + embed the full document text so the chatbot can
    // retrieve and cite it. Runs after structured extraction but doesn't
    // depend on it — chat works even for fields the structured extractor
    // couldn't confidently parse into the fixed schema.
    try {
      const { chunkCount, embeddingProvider } = await upsertPolicyChunks({
        policyId: policy._id,
        ownerAccountId: policy.ownerAccountId,
        text,
        sourceLabel: policy.policyName || policy.insurerName || policy.sourceDocument.originalFilename
      });
      emitToUser(policy.ownerAccountId, 'policy-extraction-update', {
        policyId, status: 'completed', stub: !!result.stub, ragIndexed: true, chunkCount, embeddingProvider
      });
    } catch (indexErr) {
      console.error('[rag-index] failed to index policy for chat', indexErr);
      emitToUser(policy.ownerAccountId, 'policy-extraction-update', { policyId, status: 'completed', stub: !!result.fields, ragIndexed: false });
    }
  } catch (err) {
    policy.extractionStatus = 'failed';
    await policy.save();
    emitToUser(policy.ownerAccountId, 'policy-extraction-update', { policyId, status: 'failed', error: err.message });
  }
}

router.get('/policies', auth, async (req, res, next) => {
  try {
    const policies = await Policy.find({ ownerAccountId: req.user.id }).sort({ createdAt: -1 });
    res.json({ policies });
  } catch (err) { next(err); }
});

router.get('/policies/:id', auth, async (req, res, next) => {
  try {
    const policy = await Policy.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!policy) return res.status(404).json({ error: 'Policy not found' });
    res.json({ policy });
  } catch (err) { next(err); }
});

// Plain-language rewrite of any clause on demand, still cited.
router.post('/policies/:id/explain-clause', auth, async (req, res, next) => {
  try {
    const { clauseText, citation } = req.body;
    if (!clauseText) return res.status(400).json({ error: 'clauseText is required' });
    const result = await explainClauseSimply(clauseText, citation);
    res.json(result);
  } catch (err) { next(err); }
});

// ---------- Suggestion Engine ----------
// Structured questionnaire -> factor-weighted ranking across user's own
// policies + comparison pool, cross-referenced with nearby hospitals.
router.post('/suggestions', auth, async (req, res, next) => {
  try {
    const { questionnaire, comparisonPoolPolicyIds = [] } = req.body;
    if (!questionnaire) return res.status(400).json({ error: 'questionnaire is required' });

    const ownPolicies = await Policy.find({ ownerAccountId: req.user.id, extractionStatus: 'completed' });
    const poolPolicies = comparisonPoolPolicyIds.length
      ? await Policy.find({ _id: { $in: comparisonPoolPolicyIds }, extractionStatus: 'completed' })
      : [];

    let nearbyHospitalNames = [];
    if (questionnaire.lat && questionnaire.lng) {
      const hospitals = await findNearbyHospitals(questionnaire.lat, questionnaire.lng);
      nearbyHospitalNames = hospitals.map((h) => h.name);
    }

    const candidatePolicies = [...ownPolicies, ...poolPolicies].filter(
      (p) => !questionnaire.policyTypes?.length || questionnaire.policyTypes.includes(p.policyType)
    );

    const ranked = rankPolicies(candidatePolicies, questionnaire, nearbyHospitalNames);
    res.json({ ranked });
  } catch (err) { next(err); }
});

// Side-by-side comparison matrix (up to 4 policies), every field cited.
router.post('/comparison-matrix', auth, async (req, res, next) => {
  try {
    const { policyIds } = req.body;
    if (!Array.isArray(policyIds) || policyIds.length === 0 || policyIds.length > 4) {
      return res.status(400).json({ error: 'Provide 1-4 policyIds' });
    }
    const policies = await Policy.find({ _id: { $in: policyIds } });
    res.json({ policies });
  } catch (err) { next(err); }
});

router.post('/comparison-matrix/export-pdf', auth, async (req, res, next) => {
  try {
    const { policyIds } = req.body;
    const policies = await Policy.find({ _id: { $in: policyIds } });
    const doc = buildComparisonSummaryPDF(policies);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="mediassist-comparison.pdf"');
    doc.pipe(res);
    doc.end();
  } catch (err) { next(err); }
});

// Scenario simulator: real out-of-pocket math against a hypothetical stay.
router.post('/policies/:id/simulate', auth, async (req, res, next) => {
  try {
    const policy = await Policy.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!policy) return res.status(404).json({ error: 'Policy not found' });
    const result = simulateOutOfPocket(policy, req.body);
    res.json(result);
  } catch (err) { next(err); }
});

// Red-flag detector — surfaces unusual exclusions/sub-limits/low CSR as warnings.
router.get('/policies/:id/red-flags', auth, async (req, res, next) => {
  try {
    const policy = await Policy.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!policy) return res.status(404).json({ error: 'Policy not found' });
    const f = policy.extractedFields || {};
    const flags = [];

    if (f.claimSettlementRatio?.found && Number(f.claimSettlementRatio.value) < 85) {
      flags.push({ severity: 'high', message: `Claim settlement ratio of ${f.claimSettlementRatio.value}% is below the 85% comfort threshold.`, citation: f.claimSettlementRatio.citation });
    }
    if (f.subLimits?.length >= 5) {
      flags.push({ severity: 'medium', message: `${f.subLimits.length} sub-limits detected — coverage may be more restrictive than it appears from the sum insured alone.` });
    }
    if (f.waitingPeriods?.preExistingCondition?.found && Number(f.waitingPeriods.preExistingCondition.value) > 36) {
      flags.push({ severity: 'medium', message: `Pre-existing condition waiting period of ${f.waitingPeriods.preExistingCondition.value} months is longer than typical.`, citation: f.waitingPeriods.preExistingCondition.citation });
    }
    if (!f.claimSettlementRatio?.found) {
      flags.push({ severity: 'info', message: 'Claim settlement ratio not found in document — verify with insurer/IRDAI filings before relying on this plan.' });
    }

    res.json({ flags });
  } catch (err) { next(err); }
});

// Renewal "should I switch" nudge — re-runs suggestion engine at renewal time.
router.get('/policies/:id/renewal-check', auth, async (req, res, next) => {
  try {
    const policy = await Policy.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!policy) return res.status(404).json({ error: 'Policy not found' });

    const pool = await Policy.find({ policyType: policy.policyType, extractionStatus: 'completed', _id: { $ne: policy._id } });
    const ranked = rankPolicies([policy, ...pool], { age: 35, familySize: 1 });
    const currentRank = ranked.findIndex((r) => String(r.policyId) === String(policy._id));
    const betterOptionExists = currentRank > 0;

    res.json({ betterOptionExists, currentRank: currentRank + 1, ranked: ranked.slice(0, 5) });
  } catch (err) { next(err); }
});

// Government scheme baseline comparison (informational only).
router.get('/government-schemes', auth, async (req, res, next) => {
  try {
    res.json({
      schemes: [
        {
          name: 'Ayushman Bharat (PM-JAY)',
          country: 'India',
          coverageAmount: 500000,
          eligibility: 'Based on SECC 2011 deprivation criteria; income and category-based.',
          label: 'informational-only-free-baseline'
        }
      ],
      note: 'This is a free baseline comparison layer, not a substitute for professional advice on eligibility.'
    });
  } catch (err) { next(err); }
});

// Fixed-time share link / QR for a policy document or comparison report —
// reuses the shared sharing service (module 4's infra).
router.post('/policies/:id/share', auth, async (req, res, next) => {
  try {
    const { duration = '1h', singleUse = false } = req.body;
    const policy = await Policy.findOne({ _id: req.params.id, ownerAccountId: req.user.id });
    if (!policy) return res.status(404).json({ error: 'Policy not found' });

    const { link, shareUrl, qrDataUrl } = await createShareLink({
      ownerAccountId: req.user.id,
      resourceType: 'policy_document',
      resourceIds: [policy._id],
      duration,
      singleUse
    });
    res.status(201).json({ link, shareUrl, qrDataUrl });
  } catch (err) { next(err); }
});

module.exports = router;
