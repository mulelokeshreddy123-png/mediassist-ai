# MediAssist AI

A healthcare platform centered on an **AI-powered Insurance Intelligence Engine**,
supported by live hospital discovery, secure medical record sharing, and
continuous health monitoring.

This is a full-stack prototype scaffold: **Node.js/Express + MongoDB backend**,
**React + Tailwind frontend**, running as two apps in one monorepo, started
together with a single command.

## Monorepo layout

```
mediassist-ai/
  backend/    Express API + Socket.io, Mongoose models, RAG/OCR/Overpass services
  frontend/   React (Vite) + Tailwind CSS client
  package.json  root scripts to install/run both together
```

## 1. Install

From the repo root:

```bash
npm run install:all
```

This installs dependencies in both `backend/` and `frontend/`.

## 2. Configure environment

```bash
cp backend/.env.example backend/.env
```

Open `backend/.env` and fill in what you have. See **"What works out of the box
vs. what needs your keys"** below for exactly which features need which
variable. At minimum, set `MONGO_URI` and `JWT_SECRET` to run anything.

The frontend needs no separate `.env` — Vite proxies `/api` and `/socket.io`
to `http://localhost:5000` in development (see `frontend/vite.config.js`).

## 3. Seed a demo account (optional but recommended)

```bash
npm run seed
```

Creates `demo@mediassist.ai` / `DemoPass123!` so you can log in immediately.
(Requires `MONGO_URI` to be set and reachable.)

## 3b. Seed the RAG chatbot's general knowledge base (recommended)

```bash
cd backend && npm run ingest-kb
```

Embeds `backend/data/insuranceFAQ.json` (co-pay, waiting periods, sum
insured, claim settlement ratio, etc.) into the vector store so the chatbot
("Ask MediAssist" in the nav) can answer general insurance questions even
before any policy is uploaded. See **`RAG_ARCHITECTURE.md`** at the repo root
for the full retrieval-augmented-generation pipeline explained end to end.

## 4. Run both servers together

From the repo root:

```bash
npm run dev
```

- Backend: http://localhost:5000
- Frontend: http://localhost:5173

(Or run `npm run dev` separately inside `backend/` and `frontend/` if you
prefer two terminals in VS Code.)

## What works out of the box vs. what needs your credentials

**Fully working with just `MONGO_URI` + `JWT_SECRET` set:**
- Auth (signup/login/forgot-password token flow — email itself is stubbed, see below), RBAC middleware
- Family Health Vault (dependents, dashboard)
- Insurance: policy upload, OCR/PDF text extraction, suggestion engine, comparison
  matrix, PDF export, scenario simulator, red-flag detector, renewal check
- Enquiry & Action Center (all 8 enquiry types, ticketing, status timeline)
- Find Care: **live** Overpass hospital queries (no key needed — OSM public API),
  caching, auto radius-expansion, in-network cross-check
- Medical History Sharing + Insurance document sharing: same underlying
  time-limited/single-use/revocable link service, QR generation, hash-chained
  audit log, live WebSocket viewer feed
- Continuous Health Monitoring: trend cards + anomaly flags (once readings exist —
  push them manually via `POST /api/health/wearables/readings` for testing)
- **Ask MediAssist (RAG chatbot)**: retrieval-augmented chat over your uploaded
  policies + a general insurance FAQ knowledge base. Retrieval uses **real,
  free, local semantic embeddings** (`@xenova/transformers`, no key, no
  cost — downloads a small model once, then fully offline) by default;
  generation activates once you configure an LLM (see below).

## Running entirely on free tiers

Every piece of this stack has a $0 option, including the LLM itself:

| Layer | Free option (default or easy switch) |
|---|---|
| Database | MongoDB Atlas free M0 cluster (512MB, no card needed for the free tier) |
| Embeddings | `EMBEDDING_PROVIDER=transformers` (default) — local, free, real semantic search |
| LLM generation | `LLM_PROVIDER=ollama` — install [Ollama](https://ollama.com) (free), `ollama pull llama3.1`, done. No key, no cost, fully local. |
| Object storage | Local encrypted-at-rest storage (default) — no cloud bucket needed |
| Hospital data | OpenStreetMap Overpass API — free, no key |
| Email | Console-logged in dev; any free-tier SMTP (e.g. Gmail SMTP, Brevo free tier) works when you're ready |

See `RAG_ARCHITECTURE.md` for the full retrieval-augmented-generation pipeline
explained end to end, including this free-tier setup in more detail.

## Tests

```bash
cd backend
npm install
npm test
```

Covers: chunking correctness (page attribution, section detection), embedding
math (cosine similarity, determinism, relevance ranking), the chatbot's
anti-hallucination guardrail (refuses to answer — and never calls an LLM —
when nothing relevant was retrieved), and, most importantly, a
**security test proving one user's policy chunks can never be retrieved by
another user's queries**. The security test uses `mongodb-memory-server`
(a real, disposable, free, in-process MongoDB) so it needs no external
database — it does need outbound internet the first time to fetch the
`mongod` binary (cached after that).

**Needs your credentials in `.env` before it does the real thing (falls back to
a clearly-labeled stub otherwise, so the UI still works end-to-end):**
- `LLM_API_KEY` (or `LLM_PROVIDER=ollama` instead — see below) — without
  either configured, policy field extraction, "explain simply" rewrites,
  symptom triage, and the RAG chatbot's generation step return honest stub
  responses (`"Not found in document"` / retrieved passages shown as-is)
  instead of calling a real model.
  - **Free option:** set `LLM_PROVIDER=ollama`, install [Ollama](https://ollama.com),
    run `ollama pull llama3.1` once. No key, no cost, fully local — every
    AI feature in the app activates.
  - **Paid option:** set `LLM_API_KEY` to an Anthropic (or OpenAI-compatible) key.
- `EMBEDDING_PROVIDER` / `OPENAI_API_KEY` — the RAG chatbot's *retrieval* step
  (separate from generation above) defaults to `EMBEDDING_PROVIDER=transformers`:
  real semantic embeddings, 100% free, running locally via `@xenova/transformers`
  (downloads a small model once from Hugging Face's public CDN, then fully
  offline — no key, no cost). Set `EMBEDDING_PROVIDER=openai` + `OPENAI_API_KEY`
  instead if you already pay for OpenAI and want to use it for embeddings, or
  `EMBEDDING_PROVIDER=local` for the original zero-download keyword-hashing
  fallback (useful for CI/sandboxes with no outbound internet at all).
- `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` — without these, emails (password
  reset, renewal reminders, enquiry updates) are logged to the backend console
  instead of actually sent.
- `GOOGLE_FIT_CLIENT_ID` / `FITBIT_CLIENT_ID` / Apple HealthKit team ID — real
  OAuth wearable sync isn't implemented yet (marked `// TODO` in
  `routes/health.js`); push readings directly via the API in the meantime.
- `STORAGE_*` (S3 credentials) — defaults to local encrypted-at-rest storage
  under `backend/uploads/`; set `STORAGE_PROVIDER=s3` and fill credentials to
  swap in a real bucket (adapter stubbed with a `// TODO` in
  `services/storageService.js`).

## Assumptions made while scaffolding

- Single Mongo database, no separate read replica/analytics store.
- "Comparison pool" policies for the suggestion engine are just other `Policy`
  documents in the same database (in a real deployment, distinguish
  user-uploaded vs. a curated market-wide pool).
- ER wait-time estimates are a deterministic placeholder
  (`services/../routes/findcare.js: estimateWait`) until a live bed-load feed
  is available — clearly marked `// TODO`.
- Government scheme eligibility (Ayushman Bharat, etc.) is a static informational
  stub — wire up a real eligibility API/dataset for production use.
- Roles are simplified to `primary | agent | admin`; dependents are not separate
  login accounts, matching the "managed under one login" requirement.
- Local file storage is used by default for uploaded documents (AES-256-CBC
  encrypted at rest) rather than a real cloud bucket, so the app runs with zero
  cloud credentials out of the box.

## Tech stack

React + Tailwind (frontend) · Node/Express + Socket.io (backend) · MongoDB
Atlas · Tesseract.js (OCR) · Nodemailer (email) · OpenStreetMap Overpass API
(hospital data, no key required) · LLM-based RAG (insurance extraction +
symptom triage, cited fields only — never hallucinated) · hash-chained audit
logging for tamper-evident sharing.
