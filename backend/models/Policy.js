const mongoose = require('mongoose');

// Every extracted field stores its value alongside a source citation
// (page/section) so the UI can render a clickable reference. If the RAG
// pipeline can't locate a field in the source document, `found` is false and
// value/citation stay null — the UI must render "Not found in document"
// rather than ever guessing.
const CitedFieldSchema = new mongoose.Schema({
  value: mongoose.Schema.Types.Mixed,
  found: { type: Boolean, default: false },
  citation: {
    page: Number,
    section: String,
    quote: String // short excerpt (kept under safe length) backing the claim
  }
}, { _id: false });

const PolicySchema = new mongoose.Schema({
  ownerAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  dependentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Dependent', default: null },

  insurerName: String,
  policyName: String,
  policyType: {
    type: String,
    enum: [
      'individual_health', 'family_floater', 'senior_citizen', 'critical_illness',
      'top_up', 'super_top_up', 'group_employer', 'maternity_rider',
      'personal_accident', 'term_life'
    ],
    required: true
  },

  sourceDocument: {
    storageKey: String,      // key in encrypted object storage
    originalFilename: String,
    mimeType: String,
    ocrUsed: Boolean,
    pageCount: Number
  },

  extractedFields: {
    sumInsured: CitedFieldSchema,
    premium: CitedFieldSchema,
    coverageInclusions: [CitedFieldSchema],
    exclusions: [CitedFieldSchema],
    waitingPeriods: {
      initial: CitedFieldSchema,
      specificDisease: CitedFieldSchema,
      preExistingCondition: CitedFieldSchema
    },
    roomRentLimit: CitedFieldSchema,
    coPayPercent: CitedFieldSchema,
    subLimits: [{ label: String, field: CitedFieldSchema }],
    claimSettlementRatio: CitedFieldSchema,
    solvencyRatio: CitedFieldSchema,
    networkHospitals: [String],
    portabilityTerms: CitedFieldSchema,
    freeLookPeriodDays: CitedFieldSchema,
    riders: [CitedFieldSchema]
  },

  extractionStatus: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: 'pending'
  },
  extractionModel: String, // LLM model used, for traceability

  renewal: {
    startDate: Date,
    endDate: Date,
    remindersSentAt: [Date]
  },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

PolicySchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model('Policy', PolicySchema);
