// Force the zero-dependency hashing provider for these tests so they run
// instantly, offline, with no model download — the transformers provider is
// exercised manually per RAG_ARCHITECTURE.md's "try it end-to-end" section
// (it needs a one-time network fetch that isn't appropriate to require in CI).
process.env.EMBEDDING_PROVIDER = 'local';

const { embedText, cosineSimilarity } = require('../services/embeddingService');

describe('embeddingService.cosineSimilarity', () => {
  it('returns 1 for identical vectors', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
  });

  it('returns 0 for orthogonal vectors', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
  });

  it('returns 0 for a zero vector rather than NaN', () => {
    expect(cosineSimilarity([0, 0, 0], [1, 2, 3])).toBe(0);
  });
});

describe('embeddingService.embedText (local hashing provider)', () => {
  it('is deterministic — the same text always embeds to the same vector', async () => {
    const a = await embedText('room rent limit is capped at 1% per day');
    const b = await embedText('room rent limit is capped at 1% per day');
    expect(a.vector).toEqual(b.vector);
  });

  it('ranks a topically-related passage above an unrelated one for a given question', async () => {
    const question = await embedText('what is my room rent limit');
    const relevant = await embedText('The room rent limit is capped at 1% of sum insured per day.');
    const unrelated = await embedText('Cosmetic surgery is not covered under any circumstances.');

    const scoreRelevant = cosineSimilarity(question.vector, relevant.vector);
    const scoreUnrelated = cosineSimilarity(question.vector, unrelated.vector);

    expect(scoreRelevant).toBeGreaterThan(scoreUnrelated);
  });

  it('returns a normalized (unit-length) vector', async () => {
    const { vector } = await embedText('some sample policy clause text');
    const norm = Math.sqrt(vector.reduce((s, v) => s + v * v, 0));
    expect(norm).toBeCloseTo(1, 5);
  });
});
