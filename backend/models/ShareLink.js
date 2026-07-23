const mongoose = require('mongoose');

// Reusable sharing-service model. Used BOTH by Medical History Sharing (module 4)
// and Insurance document/report sharing (module 1) so there is one consistent,
// auditable mechanism app-wide.
const ShareLinkSchema = new mongoose.Schema({
  ownerAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  resourceType: {
    type: String,
    enum: ['medical_record', 'policy_document', 'comparison_report'],
    required: true
  },
  resourceIds: [{ type: mongoose.Schema.Types.ObjectId }],
  scope: { type: String, enum: ['full', 'critical_only'], default: 'full' },

  token: { type: String, required: true, unique: true, index: true },
  singleUse: { type: Boolean, default: false },
  used: { type: Boolean, default: false },

  expiresAt: { type: Date, required: true },
  revoked: { type: Boolean, default: false },
  revokedAt: Date,

  views: [{
    viewedAt: { type: Date, default: Date.now },
    ip: String,
    userAgent: String
  }],

  createdAt: { type: Date, default: Date.now }
});

ShareLinkSchema.methods.isActive = function () {
  return !this.revoked && !(this.singleUse && this.used) && this.expiresAt > new Date();
};

module.exports = mongoose.model('ShareLink', ShareLinkSchema);
