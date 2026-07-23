# RAG Chatbot — Architecture & Flow

This document explains **what was added**, **how RAG (Retrieval-Augmented
Generation) works in this app**, and **exactly where each piece lives in the
codebase**, so you can extend it or explain it in an interview/demo.

> TL;DR: your policy documents already had an LLM extraction step
> (`ragService.extractPolicyFields`) but no *retrieval* — the whole document
> was stuffed into the prompt. That's not RAG, it's "long-context stuffing."
> This adds the missing piece: **chunking → embedding → vector storage →
> similarity search → grounded generation**, wired into a new chat UI
> ("Ask MediAssist").

---

## 1. Why RAG, and why it wasn't really RAG before

| Before | After |
|---|---|
| Whole document text pasted into one LLM call | Document split into small chunks |
| No notion of "which passage answered this" beyond a single quote per field | Every chunk individually embedded and searchable |
| Only worked for the fixed extraction schema (sumInsured, exclusions, …) | Works for **any free-form question**, including ones the schema doesn't cover |
| No persistent index — re-asked every time from raw text | Chunks + embeddings persisted once at upload time, reused for every future question |
| No conversational memory | Multi-turn conversations with follow-up context |

RAG = **R**etrieve relevant text → **A**ugment the prompt with it → **G**enerate
an answer grounded in it. The "retrieve" step is what makes it scale past a
single document and past a fixed field schema.

---

## 2. The two pipelines

### 2a. Ingestion pipeline (runs once per uploaded policy)

```
Upload PDF/image
      │
      ▼
routes/insurance.js  POST /policies/upload
      │  (existing) OCR / pdf-parse → page-tagged text "[PAGE n] ..."
      ▼
services/ocrService.js
      │
      ▼
routes/insurance.js  runExtraction()
      │
      ├──► services/ragService.js  extractPolicyFields()   (existing, unchanged)
      │        structured fields (sumInsured, exclusions, …), each cited
      │
      └──► services/vectorStore.js  upsertPolicyChunks()    ◄── NEW
               │
               ├─► services/chunkingService.js  chunkDocument()
               │      splits page-tagged text into ~220-word, page-aware,
               │      overlapping chunks; tags each with a detected
               │      section heading if one is present
               │
               ├─► services/embeddingService.js  embedBatch()
               │      turns every chunk's text into a vector
               │      (local hashing vectorizer by default, or real
               │      OpenAI embeddings if configured)
               │
               └─► models/DocumentChunk.js
                      persists { text, page, section, embedding[],
                                 policyId, ownerAccountId } per chunk
```

**Where:** `backend/routes/insurance.js` → `runExtraction()` now calls
`upsertPolicyChunks()` right after structured extraction completes. It's
wrapped in its own try/catch so a chunking failure never breaks the existing
extraction flow — chat indexing is additive, not a hard dependency.

A second, independent ingestion path seeds a **general insurance knowledge
base** (glossary/FAQ, not tied to any user's policy) so the bot can answer
"what is co-pay?" even for a user with zero uploads:

```
backend/data/insuranceFAQ.json  (8 articles: co-pay, waiting periods,
                                  sum insured, CSR, network hospitals,
                                  room rent, free-look, portability)
      │
      ▼
backend/scripts/ingestKnowledgeBase.js   (npm run ingest-kb)
      │
      ▼
services/vectorStore.js  upsertKnowledgeBaseArticle()
      │  (same chunk → embed → store path, ownerAccountId = null)
      ▼
models/DocumentChunk.js   (source: 'knowledge_base')
```

Run this once after seeding your database:
```bash
cd backend
npm run ingest-kb
```

### 2b. Query pipeline (runs on every chat message)

```
User types a question in the chat UI
      │
      ▼
frontend/src/pages/Chatbot.jsx
      │  POST /api/chat/conversations/:id/messages  { message }
      ▼
routes/chat.js
      │
      ├─ 1. RETRIEVE
      │     services/vectorStore.js  similaritySearch()
      │       - embeds the question (embeddingService.embedText)
      │       - Mongo query scoped to:
      │           • this user's own policy_document chunks
      │             (optionally narrowed to conversation.scopePolicyIds)
      │           • + shared knowledge_base chunks
      │       - brute-force cosine similarity over the scoped candidates
      │       - keeps only chunks above VECTOR_SIMILARITY_THRESHOLD
      │       - returns top CHAT_TOP_K, each with a relevance score
      │
      ├─ 2. AUGMENT
      │     services/ragService.js  formatContextForPrompt()
      │       - turns retrieved chunks into labeled "Passage N | source |
      │         page | section" blocks
      │       - appends the last few turns of conversation history
      │         (for natural follow-ups like "what about the second policy?")
      │
      ├─ 3. GENERATE
      │     services/ragService.js  answerInsuranceQuestion()
      │       - calls the LLM (same Anthropic /v1/messages endpoint as
      │         extractPolicyFields, so it shares LLM_API_KEY / LLM_MODEL)
      │       - system prompt forces: answer ONLY from CONTEXT, cite every
      │         claim as [source: X, page Y], say "not found" rather than
      │         guess, no professional/medical/legal advice
      │       - parses the model's [source: ..., page ...] tags back out
      │         into structured citation objects
      │
      └─ 4. PERSIST
            models/ChatMessage.js
              stores the user turn AND the assistant turn, and — critically —
              the assistant turn stores retrievedChunks (every chunk that was
              *available* to the model, with its score) separately from
              citations (the chunks the model actually *used*). This is what
              lets the UI show a full "Sources" list per answer and lets you
              audit *why* the bot said what it said.
      │
      ▼
frontend renders the answer + a "Sources" strip with score/page/section
```

---

## 3. Where everything lives (file map)

| Concern | File | Status |
|---|---|---|
| Chunking (page-aware, overlapping) | `backend/services/chunkingService.js` | **new** |
| Embeddings (local hashing + optional OpenAI) | `backend/services/embeddingService.js` | **new** |
| Vector storage + similarity search | `backend/services/vectorStore.js` | **new** |
| Chunk schema | `backend/models/DocumentChunk.js` | **new** |
| Conversation schema | `backend/models/Conversation.js` | **new** |
| Chat message schema (with citations trail) | `backend/models/ChatMessage.js` | **new** |
| Grounded generation + prompt | `backend/services/ragService.js` → `answerInsuranceQuestion()` | **added to existing file** |
| Chat REST API | `backend/routes/chat.js` | **new**, mounted at `/api/chat` in `server.js` |
| Ingestion hook (upload → chunks) | `backend/routes/insurance.js` → `runExtraction()` | **edited** |
| General knowledge base data | `backend/data/insuranceFAQ.json` | **new** |
| Knowledge base seed script | `backend/scripts/ingestKnowledgeBase.js` | **new**, run via `npm run ingest-kb` |
| Chat UI | `frontend/src/pages/Chatbot.jsx` | **new**, route `/chat`, nav item "Ask MediAssist" |
| Config | `backend/.env.example` | **edited** — `EMBEDDING_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_EMBEDDING_MODEL`, `CHAT_TOP_K`, `VECTOR_SIMILARITY_THRESHOLD` |

---

## 4. Data model additions

```
DocumentChunk
  ownerAccountId   → null for knowledge_base, else the uploading user
  policyId         → which Policy this chunk came from (null for KB articles)
  source           → 'policy_document' | 'knowledge_base'
  sourceLabel      → display name (insurer/policy name, or FAQ title)
  text, page, section, chunkIndex
  embedding[]      → float vector
  embeddingProvider / embeddingModel

Conversation
  ownerAccountId
  title            → auto-set from the first message
  scopePolicyIds[] → optional narrowing to specific policies

ChatMessage
  conversationId, role ('user'|'assistant'), content
  retrievedChunks[] → { chunkId, score, sourceLabel, page, section }
  citations[]       → { sourceLabel, page, section, quote }
  groundedness      → 'grounded' | 'no_relevant_context' | 'stub'
```

`groundedness` is worth calling out: it's set to `no_relevant_context` when
retrieval returns nothing above the similarity threshold, **before** the LLM
is even called — the system refuses to answer rather than let the model
free-associate from its own training data about insurance in general. That's
the same anti-hallucination principle your extraction pipeline already uses
(`found: false` fields), applied to chat.

---

## 5. Retrieval scoping & security

Every retrieval query filters **in the MongoDB query itself**, not after the
fact:
```js
{ $or: [
  { source: 'policy_document', ownerAccountId, policyId: { $in: policyIds } }, // or just ownerAccountId
  { source: 'knowledge_base' }
]}
```
A user can never retrieve another user's policy chunks — there is no code
path where results are fetched broadly and filtered client-side afterward.

---

## 6. What's "real" vs. stubbed out of the box

Matches this project's existing philosophy (see main `README.md`): everything
works with zero paid API keys, and upgrades automatically once you add them.

- **Chunking**: fully real, no key needed.
- **Embeddings**: **real** semantic embeddings by default now
  (`EMBEDDING_PROVIDER=transformers`), running fully locally via
  `@xenova/transformers` (model: `Xenova/all-MiniLM-L6-v2`) — no key, no
  cost. The model downloads once from Hugging Face's public CDN and is
  cached under `backend/.cache/transformers/`; every embed call after that is
  fully offline. This replaced the earlier keyword-hashing vectorizer (still
  available as `EMBEDDING_PROVIDER=local`, an instant zero-download fallback
  for sandboxes with no outbound internet at all — the transformers provider
  also falls back to it automatically if the one-time model download fails).
  Set `EMBEDDING_PROVIDER=openai` + `OPENAI_API_KEY` instead if you already
  pay for OpenAI and prefer its embeddings.
- **Generation**: needs an LLM configured — either `LLM_API_KEY` (Anthropic,
  paid), or **`LLM_PROVIDER=ollama`** for a fully free, fully local model
  (install [Ollama](https://ollama.com), `ollama pull llama3.1`, done — no
  key, no cost). Without either, the chat endpoint still returns the
  retrieved passages themselves (clearly marked as a stub) instead of a
  generated answer — so retrieval is testable end-to-end with zero
  configuration, generation activates once either provider is set.

---

## 7. Scaling path (brute-force → real vector DB)

At demo scale (a handful of policies per user, a few hundred chunks total),
looping over chunks in Node and computing cosine similarity is simpler and
faster to iterate on than standing up a vector database. Once chunk volume
grows, swap **only** `vectorStore.js`'s `similaritySearch()` internals:

- **MongoDB Atlas Vector Search** (least migration — same schema, add a
  `$vectorSearch` aggregation stage and an Atlas vector index on `embedding`).
- **Pinecone / Weaviate / Qdrant** — keep `DocumentChunk` as the system of
  record for text + citations; store `{ id, embedding }` in the vector DB and
  join back by `_id`.
- **Postgres + pgvector** if you migrate off Mongo entirely.

No caller of `similaritySearch()` needs to change — `routes/chat.js` and
`ragService.js` only see `{ text, page, section, sourceLabel, score }`.

---

## 8. Try it end-to-end

```bash
npm run install:all        # from repo root
cp backend/.env.example backend/.env
# fill in MONGO_URI, JWT_SECRET at minimum; LLM_API_KEY to see real answers
cd backend && npm run ingest-kb   # seed the general FAQ knowledge base
cd .. && npm run dev
```

1. Log in (or `npm run seed` for a demo account), go to **Insurance AI →
   upload a policy PDF**. Wait for extraction to finish (WebSocket-driven
   status update) — this is also when chunking/embedding runs.
2. Go to **Ask MediAssist** in the left nav.
3. Ask a question like *"What's my room rent limit?"* — the answer will cite
   the exact page. Ask *"What is co-pay?"* with zero policies uploaded — it
   still answers, from the general knowledge base.
4. Ask something not in any document (e.g. *"What's the capital of
   France?"*) — it should refuse rather than answer from general knowledge,
   proving the grounding constraint is actually working.

## 9. Running the whole thing for $0

Nothing in this pipeline requires a paid API to work end-to-end:

```bash
# .env
EMBEDDING_PROVIDER=transformers      # free, local, real semantic embeddings (default)
LLM_PROVIDER=ollama                  # free, local generation
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1
```
Install [Ollama](https://ollama.com) (free) and run `ollama pull llama3.1`
once — after that, extraction, chat generation, "explain simply," and
symptom triage all work with zero API keys and zero per-request cost.
`services/ragService.js`'s `callLLM()` is the single place that knows which
provider is active; switching providers never requires touching a route.

## 10. Guardrails against abuse on a free/rate-limited setup

`server.js` applies a dedicated, tighter rate limiter (`LLM_RATE_LIMIT_PER_15MIN`,
default 30 requests/15min per IP) to `/api/chat/*` and the policy-upload
endpoint specifically, on top of the app-wide limiter — these are the only
endpoints that trigger an LLM call, so they're the ones worth protecting
whether you're rate-limited by a free API tier or just by your own laptop's
CPU running Ollama.

## 11. Tests

```bash
cd backend
npm install
npm test
```

- `tests/chunkingService.test.js` — page attribution, section detection, edge cases.
- `tests/embeddingService.test.js` — cosine similarity correctness, determinism,
  and (most importantly) that a topically-relevant passage actually ranks
  above an unrelated one for a given question.
- `tests/ragService.grounding.test.js` — proves the anti-hallucination
  guardrail: zero retrieved chunks → refusal, **without ever calling an LLM**;
  no LLM configured → an honestly-labeled stub, not a silent failure.
- `tests/vectorStore.security.test.js` — the most important test in the
  suite: proves, against a real (in-memory, free) MongoDB instance, that
  `similaritySearch()` can never return one user's policy chunks to another
  user's query, and that `scopePolicyIds` narrowing and the shared knowledge
  base both behave correctly. Uses `mongodb-memory-server`, which downloads a
  local `mongod` binary the first time it runs (cached after that) — this
  needs outbound internet on first run but no external database or Docker.
