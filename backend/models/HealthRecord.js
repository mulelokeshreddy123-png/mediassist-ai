const mongoose = require('mongoose');

const HealthRecordSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  dependentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Dependent', default: null },
  recordType: { type: String, enum: ['lab_report', 'prescription', 'discharge_summary', 'imaging', 'other'], default: 'other' },
  title: String,
  storageKey: String,
  mimeType: String,
  ocrText: String,
  criticalFlag: { type: Boolean, default: false }, // included in "critical-only" share scope
  recordDate: Date,
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('HealthRecord', HealthRecordSchema);
