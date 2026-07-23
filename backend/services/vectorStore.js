// ---------------------------------------------------------------------------
// vectorStore.js
//
// Step 3 & 4 of the RAG pipeline: store embedded chunks (ingestion) and
// retrieve the most relevant ones for a question (retrieval).
//
// Implementation note: similarity search here is brute-force cosine
// similarity computed in Node, over chunks pre-filtered by MongoDB
// ($match on ownerAccountId/policyId/source). That's the right trade-off at
// demo scale (a handful of policies per user, a few hundred chunks) — no
// extra infrastructure required.
//
// TODO(prod / scale-up): once chunk counts grow past a few thousand per
// user, replace the in-memory loop below with a real vector index. Either:
//   (a) MongoDB Atlas Vector Search — keep this same schema, add a
//       `$vectorSearch` aggregation stage:
//         DocumentChunk.aggregate([
//           { $vectorSearch: { index: 'chunk_vector_index', path: 'embedding',
//               queryVector, numCandidates: 200, limit: topK,
//               filter: { ownerAccountId: { $eq: ownerId } } } }
//         ])
//   (b) A dedicated vector DB (Pinecone/Weaviate/Qdrant) or Postgres+pgvector
//       — keep DocumentChunk as the system of record for text/citations, and
//       store only { id, embedding } in the vector DB, joining by _id.
// Either swap only touches this file — routes/services calling
// similaritySearch() don't need to change.
// ---------------------------------------------------------------------------

const DocumentChunk = require('../models/DocumentChunk');
const { embedText, embedBatch, cosineSimilarity } = require('./embeddingService');
const { chunkDocument } = require('./chunkingService');

const DEFAULT_TOP_K = Number(process.env.CHAT_TOP_K || 5);
const SIMILARITY_THRESHOLD = Number(process.env.VECTOR_SIMILARITY_THRESHOLD || 0.12);

/**
 * Ingest a full document's text: chunk it, embed every chunk, and persist.
 * Replaces any previously stored chunks for the same policy (re-upload /
 * re-extraction safe).
 */
async function upsertPolicyChunks({ policyId, ownerAccountId, text, sourceLabel }) {
  await DocumentChunk.deleteMany({ policyId });

  const rawChunks = chunkDocument(text);
  if (!rawChunks.length) return { chunkCount: 0 };

  const embeddings = await embedBatch(rawChunks.map((c) => c.text));

  const docs = rawChunks.map((chunk, i) => ({
    ownerAccountId,
    policyId,
    source: 'policy_document',
    sourceLabel,
    chunkIndex: chunk.chunkIndex,
    text: chunk.text,
    page: chunk.page,
    section: chunk.section,
    embedding: embeddings[i].vector,
    embeddingProvider: embeddings[i].provider,
    embeddingModel: embeddings[i].model
  }));

  await DocumentChunk.insertMany(docs);
  return { chunkCount: docs.length, embeddingProvider: embeddings[0]?.provider };
}

/**
 * Ingest a general (non-policy-specific) knowledge-base article — e.g. an
 * insurance glossary/FAQ entry — visible to every user (ownerAccountId=null).
 * Used by scripts/ingestKnowledgeBase.js.
 */
async function upsertKnowledgeBaseArticle({ articleId, title, text }) {
  await DocumentChunk.deleteMany({ source: 'knowledge_base', sourceLabel: title });

  const rawChunks = chunkDocument(text);
  const embeddings = await embedBatch(rawChunks.map((c) => c.text));

  const docs = rawChunks.map((chunk, i) => ({
    ownerAccountId: null,
    policyId: null,
    source: 'knowledge_base',
    sourceLabel: title,
    chunkIndex: chunk.chunkIndex,
    text: chunk.text,
    page: null,
    section: articleId,
    embedding: embeddings[i].vector,
    embeddingProvider: embeddings[i].provider,
    embeddingModel: embeddings[i].model
  }));

  await DocumentChunk.insertMany(docs);
  return { chunkCount: docs.length };
}

/**
 * Retrieval: embed the query, fetch scoped candidate chunks, score by cosine
 * similarity, return the top-K above a minimum relevance threshold.
 *
 * Security-critical: ownerAccountId scoping happens in the DB query itself
 * (never filtered client-side after the fact), so a similarity match can
 * never leak another user's policy text.
 */
async function similaritySearch({ query, ownerAccountId, policyIds = null, topK = DEFAULT_TOP_K, includeKnowledgeBase = true }) {
  const { vector: queryVector } = await embedText(query);

  const scopeFilters = [];
  if (policyIds && policyIds.length) {
    scopeFilters.push({ source: 'policy_document', ownerAccountId, policyId: { $in: policyIds } });
  } else {
    scopeFilters.push({ source: 'policy_document', ownerAccountId });
  }
  if (includeKnowledgeBase) {
    scopeFilters.push({ source: 'knowledge_base' });
  }

  const candidates = await DocumentChunk.find({ $or: scopeFilters }).lean();

  const scored = candidates
    .map((chunk) => ({ chunk, score: cosineSimilarity(queryVector, chunk.embedding) }))
    .filter((s) => s.score >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map(({ chunk, score }) => ({
    chunkId: chunk._id,
    text: chunk.text,
    page: chunk.page,
    section: chunk.section,
    source: chunk.source,
    sourceLabel: chunk.sourceLabel,
    policyId: chunk.policyId,
    score
  }));
}

module.exports = { upsertPolicyChunks, upsertKnowledgeBaseArticle, similaritySearch, SIMILARITY_THRESHOLD, DEFAULT_TOP_K };
