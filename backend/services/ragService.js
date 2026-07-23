const fetch = require('node-fetch');

// ---------------------------------------------------------------------------
// Shared LLM client. Two providers so the ENTIRE app — extraction, plain-
// language rewrites, symptom triage, and the RAG chatbot — can run for
// literally $0 with no API key at all:
//
//   LLM_PROVIDER=anthropic (default)  -> needs LLM_API_KEY (paid, but this
//                                        is the only piece of the stack that
//                                        isn't free-by-default)
//   LLM_PROVIDER=ollama               -> zero cost, zero key, fully local.
//                                        Requires installing Ollama
//                                        (https://ollama.com, free) and
//                                        pulling a model once:
//                                          ollama pull llama3.1
//                                        Then just set LLM_PROVIDER=ollama —
//                                        no other config needed.
//
// Every function below calls callLLM() instead of hitting fetch directly, so
// this is the only place that knows which provider is active.
// ---------------------------------------------------------------------------

async function callLLM({ system, userContent, maxTokens = 1000 }) {
  const provider = (process.env.LLM_PROVIDER || 'anthropic').toLowerCase();

  if (provider === 'ollama') {
    const base = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
    const model = process.env.OLLAMA_MODEL || 'llama3.1';
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userContent }
        ],
        options: { num_predict: maxTokens }
      })
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Ollama call failed: ${res.status} ${text} (is 'ollama serve' running and the model pulled?)`);
    }
    const data = await res.json();
    return { text: data.message?.content?.trim() || '', model: `ollama:${model}` };
  }

  // Default: Anthropic.
  const apiKey = process.env.LLM_API_KEY;
  const base = process.env.LLM_API_BASE || 'https://api.anthropic.com/v1';
  const model = process.env.LLM_MODEL || 'claude-sonnet-4-6';

  const res = await fetch(`${base}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: userContent }]
    })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LLM call failed: ${res.status} ${text}`);
  }
  const data = await res.json();
  const textBlock = (data.content || []).find((b) => b.type === 'text');
  return { text: textBlock?.text?.trim() || '', model };
}

// True once *some* free-or-paid LLM is actually usable — i.e. either the
// user picked the fully-free local Ollama provider, or set a real key for
// the paid Anthropic provider. Centralizing this means every function below
// gives the same honest stub behavior when neither is configured.
function isLLMConfigured() {
  const provider = (process.env.LLM_PROVIDER || 'anthropic').toLowerCase();
  return provider === 'ollama' || !!process.env.LLM_API_KEY;
}

// Calls the configured LLM to extract structured, CITED policy fields from raw
// document text. This is the core of the "no hallucinated policy terms" rule:
// the prompt forces the model to either point to an exact page/section/quote
// backing every field, or explicitly mark the field as not found.

const EXTRACTION_SYSTEM_PROMPT = `You are an insurance-policy extraction engine.
You will be given the raw text of a policy document, with page markers like [PAGE 3].
Extract the following fields as JSON only (no prose): sumInsured, premium,
coverageInclusions (array), exclusions (array), waitingPeriods {initial,
specificDisease, preExistingCondition}, roomRentLimit, coPayPercent, subLimits
(array of {label, ...}), claimSettlementRatio, solvencyRatio, networkHospitals
(array of names), portabilityTerms, freeLookPeriodDays, riders (array).

For EVERY field, return an object of the shape:
{ "value": <the extracted value or null>, "found": <true|false>,
  "citation": { "page": <number|null>, "section": <string|null>, "quote": "<=15-word supporting excerpt or null" } }

Rules:
- If a field cannot be located verbatim or near-verbatim in the supplied text, set found=false, value=null, citation=null. NEVER invent or infer a value.
- "quote" must be a short excerpt actually present in the source text (do not paraphrase into the quote).
- Return ONLY valid JSON, no markdown fences, no commentary.`;

async function extractPolicyFields(documentText) {
  if (!isLLMConfigured()) {
    return {
      stub: true,
      note: 'No LLM configured — returning an empty, clearly-marked extraction. Set LLM_API_KEY (Anthropic), or LLM_PROVIDER=ollama for a fully free local model, in .env to enable real extraction.',
      fields: emptyFieldSet()
    };
  }

  const { text, model } = await callLLM({
    system: EXTRACTION_SYSTEM_PROMPT,
    userContent: documentText.slice(0, 100000),
    maxTokens: 4000
  });

  let parsed;
  try {
    parsed = JSON.parse(text.replace(/```json|```/g, '').trim());
  } catch (e) {
    throw new Error('Failed to parse LLM JSON output: ' + e.message);
  }

  return { stub: false, model, fields: parsed };
}

function emptyFieldSet() {
  const notFound = { value: null, found: false, citation: null };
  return {
    sumInsured: notFound, premium: notFound, coverageInclusions: [], exclusions: [],
    waitingPeriods: { initial: notFound, specificDisease: notFound, preExistingCondition: notFound },
    roomRentLimit: notFound, coPayPercent: notFound, subLimits: [],
    claimSettlementRatio: notFound, solvencyRatio: notFound, networkHospitals: [],
    portabilityTerms: notFound, freeLookPeriodDays: notFound, riders: []
  };
}

// "Explain like I'm choosing this for my parents" — plain-language rewrite of a
// single cited clause, still anchored to the same citation.
async function explainClauseSimply(clauseText, citation) {
  if (!isLLMConfigured()) {
    return { stub: true, explanation: 'No LLM configured — plain-language rewrite unavailable in stub mode.', citation };
  }
  const { text } = await callLLM({
    system: 'Rewrite the given insurance clause in plain, warm language a non-expert could explain to an elderly parent. Do not add facts not present in the clause.',
    userContent: clauseText,
    maxTokens: 500
  });
  return { stub: false, explanation: text, citation };
}

// AI symptom-checker triage — routes to a specialty + urgency level, never a diagnosis.
async function triageSymptoms(symptomDescription) {
  if (!isLLMConfigured()) {
    return { stub: true, urgency: 'unknown', specialty: 'general', note: 'No LLM configured.' };
  }
  const { text } = await callLLM({
    system: `You triage symptoms to route users to the right care LEVEL and SPECIALTY. You never diagnose.
Return JSON only: { "urgency": "emergency"|"urgent"|"routine", "specialty": string, "reasoning": string }`,
    userContent: symptomDescription,
    maxTokens: 300
  });
  try {
    return { stub: false, ...JSON.parse(text.replace(/```json|```/g, '').trim()) };
  } catch {
    return { stub: false, urgency: 'routine', specialty: 'general', reasoning: text };
  }
}

// ---------------------------------------------------------------------------
// RAG CHATBOT — the augmentation + generation steps (retrieval itself lives
// in vectorStore.js; this function is only reached after chunks have already
// been retrieved by routes/chat.js).
//
// Design goal: the model must answer ONLY from the supplied chunks. If the
// retrieved chunks don't actually contain the answer, it must say so rather
// than fall back on general insurance knowledge that wasn't verified against
// *this* user's *this* policy — the same "never hallucinate a policy term"
// rule as extractPolicyFields, now applied to a conversational interface.
// ---------------------------------------------------------------------------

const CHAT_SYSTEM_PROMPT = `You are MediAssist AI's insurance chatbot. You answer questions using ONLY the
"CONTEXT" passages provided below — each is tagged with a source label, page number, and section.

Rules (follow strictly):
1. Answer using only facts present in CONTEXT. Do not use outside/general knowledge about insurance to
   fill gaps, even if you're confident it's typically true — policies vary and the user needs facts
   about THEIR document, not general norms.
2. Every factual claim in your answer must be followed by a citation tag in the form
   [source: <sourceLabel>, page <page>]. If a claim draws on more than one passage, include multiple tags.
3. If the CONTEXT does not contain enough information to answer, say so plainly — e.g. "I couldn't find
   this in your uploaded policy documents — you may want to confirm with your insurer." Do not guess.
4. Keep answers concise and in plain language a non-expert can follow. Bullet points are fine for lists
   (e.g. multiple exclusions).
5. You are not a licensed insurance advisor or doctor. For anything requiring professional judgment
   (legal interpretation, medical decisions, claims disputes), say so and suggest the user confirm with
   a professional or the insurer directly.
6. Never invent a policy number, amount, date, or name that isn't in CONTEXT.`;

function formatContextForPrompt(retrievedChunks) {
  return retrievedChunks
    .map(
      (c, i) =>
        `--- Passage ${i + 1} | source: ${c.sourceLabel || 'Unknown document'} | page: ${c.page ?? 'n/a'}${c.section ? ` | section: ${c.section}` : ''} ---\n${c.text}`
    )
    .join('\n\n');
}

/**
 * The core RAG "generate" step: given a user question, the chunks retrieved
 * for it, and recent conversation history, produce a grounded, cited answer.
 */
async function answerInsuranceQuestion({ question, retrievedChunks, conversationHistory = [] }) {
  if (!retrievedChunks || retrievedChunks.length === 0) {
    return {
      stub: false,
      groundedness: 'no_relevant_context',
      answer:
        "I couldn't find anything relevant to that in your uploaded policy documents or our general knowledge base. Try uploading the relevant policy first, or rephrase your question.",
      citations: []
    };
  }

  if (!isLLMConfigured()) {
    // Offline-friendly stub: still genuinely useful — shows exactly which
    // passages *would* have been used, so the retrieval half of RAG is
    // fully testable without any LLM at all.
    return {
      stub: true,
      groundedness: 'stub',
      answer:
        `No LLM configured — showing the passages retrieval found for "${question}" instead of a generated answer. ` +
        `Set LLM_API_KEY (Anthropic) or LLM_PROVIDER=ollama (fully free, local) in backend/.env to enable real, cited answers.`,
      citations: retrievedChunks.map((c) => ({ sourceLabel: c.sourceLabel, page: c.page, section: c.section, quote: c.text.slice(0, 140) }))
    };
  }

  const historyBlock = conversationHistory
    .slice(-6) // keep the prompt small; only recent turns matter for follow-ups
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const userPrompt = `CONTEXT:\n${formatContextForPrompt(retrievedChunks)}\n\n${
    historyBlock ? `RECENT CONVERSATION:\n${historyBlock}\n\n` : ''
  }QUESTION: ${question}`;

  const { text: answer, model } = await callLLM({ system: CHAT_SYSTEM_PROMPT, userContent: userPrompt, maxTokens: 900 });

  // Extract the citation tags the model produced, e.g. "[source: Acme Health Plan, page 4]"
  const citationPattern = /\[source:\s*([^,\]]+),\s*page\s*([\w.]+)\]/gi;
  const citations = [];
  let m;
  while ((m = citationPattern.exec(answer)) !== null) {
    citations.push({ sourceLabel: m[1].trim(), page: m[2].trim() });
  }

  return { stub: false, groundedness: 'grounded', answer, model, citations };
}

module.exports = { extractPolicyFields, explainClauseSimply, triageSymptoms, answerInsuranceQuestion, isLLMConfigured, callLLM };
