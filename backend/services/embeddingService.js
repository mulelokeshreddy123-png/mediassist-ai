// ---------------------------------------------------------------------------
// embeddingService.js
//
// Step 2 of the RAG pipeline: turn a chunk of text (or a user question) into
// a fixed-length numeric vector so we can compare "meaning-closeness" with
// cosine similarity instead of exact keyword matching.
//
// Three providers, chosen by env var, all usable on the free tier:
//
//   EMBEDDING_PROVIDER=transformers (default) -> REAL semantic embeddings,
//        100% free, runs fully locally, no API key. Uses @xenova/transformers
//        to run a small sentence-embedding model (all-MiniLM-L6-v2, ~25MB,
//        quantized) directly in Node via ONNX Runtime. First call downloads
//        the model once from Hugging Face's public CDN (free, no account
//        needed) and caches it under backend/.cache/ — every call after that
//        is fully offline. This is what makes retrieval understand that
//        "out-of-pocket maximum" and "co-pay limit" are related concepts,
//        which pure keyword hashing cannot do.
//   EMBEDDING_PROVIDER=openai  -> real OpenAI embeddings, needs OPENAI_API_KEY
//        (kept for teams who already pay for OpenAI and want higher quality).
//   EMBEDDING_PROVIDER=local   -> the original zero-dependency hashing-trick
//        bag-of-words vectorizer. Instant, no download, no model — useful as
//        a CI/offline-sandbox fallback where even a one-time model download
//        isn't possible. transformers falls back to this automatically if
//        the model can't be loaded (see loadTransformerPipeline below).
// ---------------------------------------------------------------------------

const fetch = require('node-fetch');

const LOCAL_DIMENSIONS = 512;

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'is',
  'are', 'was', 'were', 'be', 'been', 'this', 'that', 'these', 'those', 'it',
  'as', 'at', 'by', 'with', 'from', 'shall', 'will', 'may', 'not', 'if', 'any'
]);

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s%]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

// A simple, dependency-free string hash (djb2) mapped into the vector's
// dimensionality. Deterministic: the same token always lands in the same
// slot, so cosine similarity between two texts reflects shared vocabulary —
// a workable stand-in for a real semantic embedding at zero cost/latency,
// and the automatic fallback if the transformers model can't load.
function hashToken(token, dims) {
  let hash = 5381;
  for (let i = 0; i < token.length; i++) {
    hash = (hash * 33) ^ token.charCodeAt(i);
  }
  return Math.abs(hash) % dims;
}

function localEmbed(text) {
  const vec = new Array(LOCAL_DIMENSIONS).fill(0);
  const tokens = tokenize(text);
  if (!tokens.length) return vec;

  for (const token of tokens) {
    const idx = hashToken(token, LOCAL_DIMENSIONS);
    const sign = hashToken(token + '_sign', 2) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

// Lazily loaded singleton — @xenova/transformers downloads/loads the model
// once per process, not once per call. If it fails (no internet for the
// first-time download, unsupported platform, etc.) we cache the failure too,
// so every subsequent call falls straight back to the hashing provider
// instead of retrying a slow failure on every single embed.
let transformerPipelinePromise = null;
let transformerUnavailable = false;

async function loadTransformerPipeline() {
  if (transformerUnavailable) return null;
  if (!transformerPipelinePromise) {
    transformerPipelinePromise = (async () => {
      try {
        // Dynamic import: @xenova/transformers ships as an ES module.
        const { pipeline, env } = await import('@xenova/transformers');
        env.cacheDir = process.env.TRANSFORMERS_CACHE_DIR || './.cache/transformers';
        const model = process.env.TRANSFORMERS_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2';
        return await pipeline('feature-extraction', model);
      } catch (err) {
        console.warn(
          `[embeddingService] Could not load local transformer model (${err.message}). ` +
          `Falling back to the zero-dependency hashing vectorizer. This is fine for offline dev; ` +
          `for real semantic search, ensure outbound internet access for the one-time model download.`
        );
        transformerUnavailable = true;
        return null;
      }
    })();
  }
  return transformerPipelinePromise;
}

async function transformerEmbed(text) {
  const extractor = await loadTransformerPipeline();
  if (!extractor) return { vector: localEmbed(text), provider: 'local-hashing-fallback', model: `hashing-${LOCAL_DIMENSIONS}d` };

  const output = await extractor(text.slice(0, 4000), { pooling: 'mean', normalize: true });
  return { vector: Array.from(output.data), provider: 'transformers-local', model: process.env.TRANSFORMERS_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2' };
}

async function openaiEmbed(text) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, input: text.slice(0, 8000) })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI embeddings failed: ${res.status} ${errText}`);
  }
  const data = await res.json();
  return data.data[0].embedding;
}

/**
 * Embed a single piece of text. Always resolves — never rejects the whole
 * ingestion/chat pipeline just because embeddings degrade to the local
 * provider; only a hard OpenAI error (e.g. bad key) throws.
 */
async function embedText(text) {
  const provider = (process.env.EMBEDDING_PROVIDER || 'transformers').toLowerCase();

  if (provider === 'openai' && process.env.OPENAI_API_KEY) {
    return { vector: await openaiEmbed(text), provider: 'openai', model: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small' };
  }
  if (provider === 'local') {
    return { vector: localEmbed(text), provider: 'local-hashing', model: `hashing-${LOCAL_DIMENSIONS}d` };
  }
  // Default: real, free, local semantic embeddings.
  return transformerEmbed(text);
}

// Batches sequentially to stay under simple rate limits; fine at demo scale.
// TODO(prod): parallelize with a concurrency limiter (e.g. p-limit) and/or
// use the provider's native batch endpoint (OpenAI accepts an array input).
async function embedBatch(texts) {
  const results = [];
  for (const text of texts) {
    results.push(await embedText(text));
  }
  return results;
}

function cosineSimilarity(a, b) {
  let dot = 0, normA = 0, normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

module.exports = { embedText, embedBatch, cosineSimilarity, LOCAL_DIMENSIONS };
