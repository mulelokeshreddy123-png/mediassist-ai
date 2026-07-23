const mongoose = require('mongoose');

// A chat session. Optionally scoped to a specific set of policies (e.g. "just
// ask about my two health policies") — if scopePolicyIds is empty, retrieval
// searches across ALL of the user's completed policies plus the shared
// general knowledge base.
const ConversationSchema = new mongoose.Schema({
  ownerAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, default: 'New conversation' },
  scopePolicyIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Policy' }],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

ConversationSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model('Conversation', ConversationSchema);
