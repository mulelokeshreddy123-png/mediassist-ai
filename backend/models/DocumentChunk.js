const mongoose = require('mongoose');

// One row per chunk of a source document (policy PDF/image, or a general
// knowledge-base article). This is the RAG "index" — what similarity search
// actually runs over. Keeping it in Mongo (rather than a separate vector DB)
// keeps the demo zero-extra-infra; see vectorStore.js for the production
// upgrade path (MongoDB Atlas Vector Search / Pinecone / pgvector).
const DocumentChunkSchema = new mongoose.Schema({
  // Scope / access control — every retrieval query MUST filter by these so a
  // user can never retrieve another user's policy text.
  ownerAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  // null ownerAccountId + source: 'knowledge_base' => globally shared, public
  // general-insurance-knowledge chunks (glossary/FAQ), answerable for anyone.
  policyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy', default: null, index: true },

  source: { type: String, enum: ['policy_document', 'knowledge_base'], required: true, index: true },
  sourceLabel: String, // e.g. insurer/policy name, or "General FAQ: Waiting Periods"

  chunkIndex: Number,
  text: { type: String, required: true },
  page: Number,
  section: String,

  embedding: { type: [Number], required: true },
  embeddingProvider: String,
  embeddingModel: String,

  createdAt: { type: Date, default: Date.now }
});

DocumentChunkSchema.index({ ownerAccountId: 1, policyId: 1 });

module.exports = mongoose.model('DocumentChunk', DocumentChunkSchema);
