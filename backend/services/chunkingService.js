// ---------------------------------------------------------------------------
// chunkingService.js
//
// Step 1 of the RAG pipeline: turn raw, page-tagged document text
// ("[PAGE n] ...") into small, overlapping, page-aware chunks that are small
// enough to embed meaningfully and large enough to retain context.
//
// Why chunk at all? Embedding an entire 40-page policy as one vector makes
// retrieval nearly useless — the vector becomes an average of everything in
// the document, so a question about "room rent limit" retrieves the whole
// document with a mediocre similarity score instead of the one paragraph
// that actually answers it. Small, overlapping chunks let similarity search
// isolate the passage that matters and cite its exact page.
// ---------------------------------------------------------------------------

const DEFAULT_MAX_WORDS = 220; // ~300 tokens, a safe size for most embedding models
const DEFAULT_OVERLAP_WORDS = 40; // preserves context across chunk boundaries

// Splits "[PAGE n]" tagged text into { page, text } segments.
function splitByPage(rawText) {
  const pageMarker = /\[PAGE\s+(\d+)\]/gi;
  const segments = [];
  let match;
  let lastIndex = 0;
  let lastPage = 1;
  const matches = [...rawText.matchAll(pageMarker)];

  if (matches.length === 0) {
    return [{ page: 1, text: rawText.trim() }];
  }

  matches.forEach((m, i) => {
    if (i === 0 && m.index > 0) {
      // Text before the first marker (rare) — attribute to page 1.
      const pre = rawText.slice(0, m.index).trim();
      if (pre) segments.push({ page: 1, text: pre });
    }
    const start = m.index + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : rawText.length;
    const text = rawText.slice(start, end).trim();
    lastPage = Number(m[1]);
    if (text) segments.push({ page: lastPage, text });
  });

  return segments;
}

// Naive sentence splitter — good enough for policy prose; avoids pulling in
// a heavy NLP dependency for a demo-scale document set.
function splitIntoSentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.?!])\s+(?=[A-Z0-9])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Greedy sentence-packing into ~maxWords chunks, with a sliding overlap so a
// clause that straddles a boundary still shows up whole in one of the chunks.
function packSentencesIntoChunks(sentences, maxWords, overlapWords) {
  const chunks = [];
  let current = [];
  let currentWordCount = 0;

  for (const sentence of sentences) {
    const wordCount = sentence.split(/\s+/).length;

    if (currentWordCount + wordCount > maxWords && current.length > 0) {
      chunks.push(current.join(' '));

      // Carry the tail of the previous chunk forward as overlap context.
      const overlapSentences = [];
      let overlapCount = 0;
      for (let i = current.length - 1; i >= 0 && overlapCount < overlapWords; i--) {
        overlapSentences.unshift(current[i]);
        overlapCount += current[i].split(/\s+/).length;
      }
      current = overlapSentences;
      currentWordCount = overlapCount;
    }

    current.push(sentence);
    currentWordCount += wordCount;
  }

  if (current.length) chunks.push(current.join(' '));
  return chunks;
}

// Tries to detect a section/heading label for a chunk, e.g. "EXCLUSIONS",
// "WAITING PERIOD", "SECTION 4 - CLAIMS PROCEDURE". Falls back to null —
// the UI just won't show a section badge for that chunk, which is fine.
function detectSection(text) {
  const headingLike = text.match(
    /\b(SECTION\s+[\w.]+[^.]{0,40}|EXCLUSIONS?|WAITING PERIOD[S]?|SUM INSURED|CO-?PAY(?:MENT)?|ROOM RENT|CLAIM[S]? PROCEDURE|NETWORK HOSPITALS?|PORTABILITY|FREE[- ]LOOK|RIDERS?|SUB[- ]LIMITS?)\b/i
  );
  return headingLike ? headingLike[0].trim().slice(0, 60) : null;
}

/**
 * Chunk a full document's page-tagged text into retrieval-ready pieces.
 * @param {string} rawText - text like "[PAGE 1]\n...\n[PAGE 2]\n..."
 * @param {object} opts
 * @returns {Array<{ text: string, page: number, section: string|null, chunkIndex: number }>}
 */
function chunkDocument(rawText, opts = {}) {
  const maxWords = opts.maxWords || DEFAULT_MAX_WORDS;
  const overlapWords = opts.overlapWords ?? DEFAULT_OVERLAP_WORDS;

  const pages = splitByPage(rawText || '');
  const chunks = [];

  for (const page of pages) {
    const sentences = splitIntoSentences(page.text);
    if (!sentences.length) continue;
    const pageChunks = packSentencesIntoChunks(sentences, maxWords, overlapWords);
    for (const text of pageChunks) {
      if (text.trim().length < 10) continue; // skip near-empty scraps
      chunks.push({ text, page: page.page, section: detectSection(text), chunkIndex: chunks.length });
    }
  }

  return chunks;
}

module.exports = { chunkDocument, splitByPage, splitIntoSentences };
