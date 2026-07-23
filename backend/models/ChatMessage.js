const mongoose = require('mongoose');

// Every assistant message stores exactly which chunks it was grounded in
// (retrievedChunks) and which of those the model actually cited in its
// answer (citations). This is what lets the UI render "Sources" under each
// answer and lets a support/compliance reviewer later audit *why* the bot
// said what it said — no answer exists without a traceable retrieval trail.
const ChatMessageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true },

  // Populated on assistant messages only:
  retrievedChunks: [{
    chunkId: mongoose.Schema.Types.ObjectId,
    score: Number,
    sourceLabel: String,
    page: Number,
    section: String
  }],
  citations: [{
    sourceLabel: String,
    page: Number,
    section: String,
    quote: String
  }],
  groundedness: {
    type: String,
    enum: ['grounded', 'no_relevant_context', 'stub'],
    default: undefined
  },

  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('ChatMessage', ChatMessageSchema);
