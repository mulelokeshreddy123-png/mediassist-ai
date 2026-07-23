const mongoose = require('mongoose');

const ENQUIRY_TYPES = [
  'new_quote', 'plan_comparison', 'claim_assistance', 'renewal',
  'portability', 'grievance', 'rider_addon', 'agent_connect'
];

const EnquirySchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ENQUIRY_TYPES, required: true },
  relatedPolicyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy', default: null },
  // Structured, type-specific form payload (kept flexible per enquiry type)
  formData: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: {
    type: String,
    enum: ['open', 'in_review', 'awaiting_customer', 'resolved', 'closed'],
    default: 'open'
  },
  queue: { type: String, default: 'general' }, // routes to internal queue by type
  ticketNumber: { type: String, unique: true },
  timeline: [{
    status: String,
    note: String,
    at: { type: Date, default: Date.now }
  }],
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Enquiry', EnquirySchema);
module.exports.ENQUIRY_TYPES = ENQUIRY_TYPES;
