// Uses mongodb-memory-server: a real MongoDB instance spun up in-process for
// tests, no Atlas connection or Docker required, entirely free. On first run
// it downloads a local MongoDB binary (one-time, cached after that).
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

process.env.EMBEDDING_PROVIDER = 'local'; // instant, offline, deterministic for tests

const DocumentChunk = require('../models/DocumentChunk');
const { upsertPolicyChunks, similaritySearch } = require('../services/vectorStore');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60000);

afterAll(async () => {
  if (mongoose.connection.readyState) await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

afterEach(async () => {
  await DocumentChunk.deleteMany({});
});

const userA = new mongoose.Types.ObjectId();
const userB = new mongoose.Types.ObjectId();
const policyA = new mongoose.Types.ObjectId();
const policyB = new mongoose.Types.ObjectId();

describe('vectorStore.similaritySearch — cross-user isolation (security-critical)', () => {
  it('never returns another user\'s policy chunks, even for an identical query', async () => {
    await upsertPolicyChunks({
      policyId: policyA,
      ownerAccountId: userA,
      text: '[PAGE 1]\nThe room rent limit for this policy is capped at 4000 rupees per day for User A.',
      sourceLabel: "User A's Policy"
    });
    await upsertPolicyChunks({
      policyId: policyB,
      ownerAccountId: userB,
      text: '[PAGE 1]\nThe room rent limit for this policy is capped at 9000 rupees per day for User B.',
      sourceLabel: "User B's Policy"
    });

    const resultsForA = await similaritySearch({
      query: 'what is my room rent limit',
      ownerAccountId: userA,
      includeKnowledgeBase: false
    });

    expect(resultsForA.length).toBeGreaterThan(0);
    for (const r of resultsForA) {
      expect(r.sourceLabel).toBe("User A's Policy");
      expect(String(r.policyId)).toBe(String(policyA));
    }
  });

  it('respects an explicit scopePolicyIds narrowing within the same user\'s own policies', async () => {
    const policyA2 = new mongoose.Types.ObjectId();
    await upsertPolicyChunks({ policyId: policyA, ownerAccountId: userA, text: '[PAGE 1]\nPolicy A covers hospitalization.', sourceLabel: 'Policy A' });
    await upsertPolicyChunks({ policyId: policyA2, ownerAccountId: userA, text: '[PAGE 1]\nPolicy A2 covers maternity benefits.', sourceLabel: 'Policy A2' });

    const scoped = await similaritySearch({
      query: 'what does this cover',
      ownerAccountId: userA,
      policyIds: [policyA2],
      includeKnowledgeBase: false
    });

    for (const r of scoped) {
      expect(String(r.policyId)).toBe(String(policyA2));
    }
  });

  it('includes shared knowledge_base chunks regardless of which user asks', async () => {
    const { upsertKnowledgeBaseArticle } = require('../services/vectorStore');
    await upsertKnowledgeBaseArticle({
      articleId: 'test-glossary',
      title: 'Test FAQ: co-pay',
      text: 'Co-payment is the percentage of the bill the policyholder pays out of pocket.'
    });

    const results = await similaritySearch({ query: 'what is co-pay', ownerAccountId: userA, includeKnowledgeBase: true });
    expect(results.some((r) => r.source === 'knowledge_base')).toBe(true);
  });
});
