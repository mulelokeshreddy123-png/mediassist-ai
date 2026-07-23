const mongoose = require('mongoose');

// A dependent profile (child, elderly parent, spouse) under the Family Health Vault.
// Not a login account — managed entirely by the primary account holder.
const DependentSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true },
  relationship: { type: String, enum: ['spouse', 'child', 'parent', 'other'], required: true },
  dob: Date,
  gender: { type: String, enum: ['male', 'female', 'other', 'unspecified'], default: 'unspecified' },
  healthProfile: {
    existingConditions: [String],
    allergies: [String],
    medications: [String]
  },
  linkedPolicyIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Policy' }],
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Dependent', DependentSchema);
