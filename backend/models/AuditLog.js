const mongoose = require('mongoose');

// Hash-chained, tamper-evident audit log. Each entry's `hash` is computed over
// its own payload + the previous entry's hash, so any retroactive edit breaks
// the chain and is detectable by services/auditChain.js:verifyChain().
const AuditLogSchema = new mongoose.Schema({
  action: { type: String, required: true },       // e.g. 'share_link.created'
  resourceType: String,                             // 'policy' | 'medical_record' | 'share_link'
  resourceId: mongoose.Schema.Types.Mixed,
  actorId: { type: String, default: 'anonymous' },
  ip: String,
  metadata: mongoose.Schema.Types.Mixed,
  prevHash: { type: String, default: '' },
  hash: { type: String, required: true },
  at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AuditLog', AuditLogSchema);
