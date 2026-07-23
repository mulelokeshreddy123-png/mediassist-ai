const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const Enquiry = require('../models/Enquiry');
const { sendEmail, templates } = require('../services/emailService');
const { emitToUser } = require('../services/socketRegistry');

const QUEUE_BY_TYPE = {
  new_quote: 'sales', plan_comparison: 'advisory', claim_assistance: 'claims',
  renewal: 'renewals', portability: 'portability', grievance: 'grievance',
  rider_addon: 'sales', agent_connect: 'advisory'
};

function generateTicketNumber() {
  return `MA-${Date.now().toString(36).toUpperCase()}`;
}

router.post('/', auth, async (req, res, next) => {
  try {
    const { type, relatedPolicyId, formData } = req.body;
    if (!Enquiry.ENQUIRY_TYPES.includes(type)) {
      return res.status(400).json({ error: `Invalid enquiry type. Must be one of: ${Enquiry.ENQUIRY_TYPES.join(', ')}` });
    }
    const enquiry = await Enquiry.create({
      accountId: req.user.id,
      type,
      relatedPolicyId: relatedPolicyId || null,
      formData: formData || {},
      queue: QUEUE_BY_TYPE[type] || 'general',
      ticketNumber: generateTicketNumber(),
      timeline: [{ status: 'open', note: 'Enquiry submitted' }]
    });

    await sendEmail({ to: req.user.email, subject: `Enquiry ${enquiry.ticketNumber} received`, html: templates.enquiryUpdate(enquiry.ticketNumber, 'open') });
    emitToUser(req.user.id, 'enquiry-update', { enquiryId: enquiry._id, status: 'open' });

    res.status(201).json({ enquiry });
  } catch (err) { next(err); }
});

router.get('/', auth, async (req, res, next) => {
  try {
    const enquiries = await Enquiry.find({ accountId: req.user.id }).sort({ createdAt: -1 });
    res.json({ enquiries });
  } catch (err) { next(err); }
});

router.get('/:id', auth, async (req, res, next) => {
  try {
    const enquiry = await Enquiry.findOne({ _id: req.params.id, accountId: req.user.id });
    if (!enquiry) return res.status(404).json({ error: 'Enquiry not found' });
    res.json({ enquiry });
  } catch (err) { next(err); }
});

// Internal status update (would normally be behind an 'agent'/'admin' role check).
router.put('/:id/status', auth, async (req, res, next) => {
  try {
    const { status, note } = req.body;
    const enquiry = await Enquiry.findOneAndUpdate(
      { _id: req.params.id },
      { status, $push: { timeline: { status, note } } },
      { new: true }
    );
    if (!enquiry) return res.status(404).json({ error: 'Enquiry not found' });

    emitToUser(enquiry.accountId, 'enquiry-update', { enquiryId: enquiry._id, status });
    res.json({ enquiry });
  } catch (err) { next(err); }
});

module.exports = router;
