const { chunkDocument, splitByPage } = require('../services/chunkingService');

const SAMPLE = `[PAGE 1]
This policy provides health coverage for the insured person and named dependents.
The sum insured under this policy is 500000 rupees per policy year.
EXCLUSIONS: Cosmetic surgery is not covered under any circumstances. Dental treatment
is excluded unless required due to an accidental injury covered elsewhere in this policy.
[PAGE 2]
ROOM RENT: The room rent limit is capped at 1% of sum insured per day, amounting to
5000 rupees per day for a standard private room category.
WAITING PERIOD: Pre-existing diseases declared at proposal stage carry a waiting period
of 36 months from the date of policy inception before any related claim becomes payable.`;

describe('chunkingService.splitByPage', () => {
  it('splits page-tagged text into per-page segments', () => {
    const pages = splitByPage(SAMPLE);
    expect(pages.length).toBe(2);
    expect(pages[0].page).toBe(1);
    expect(pages[1].page).toBe(2);
    expect(pages[0].text).toMatch(/sum insured/i);
    expect(pages[1].text).toMatch(/room rent/i);
  });

  it('treats text with no page markers as a single page-1 segment', () => {
    const pages = splitByPage('Just some plain text with no markers at all.');
    expect(pages.length).toBe(1);
    expect(pages[0].page).toBe(1);
  });
});

describe('chunkingService.chunkDocument', () => {
  it('produces multiple small, page-tagged chunks rather than one giant blob', () => {
    const chunks = chunkDocument(SAMPLE, { maxWords: 25, overlapWords: 5 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.page).toBeGreaterThanOrEqual(1);
      expect(typeof c.text).toBe('string');
      expect(c.text.length).toBeGreaterThan(0);
    }
  });

  it('correctly attributes chunks to the page they came from', () => {
    const chunks = chunkDocument(SAMPLE, { maxWords: 25, overlapWords: 5 });
    const roomRentChunk = chunks.find((c) => /room rent/i.test(c.text));
    expect(roomRentChunk).toBeDefined();
    expect(roomRentChunk.page).toBe(2);
  });

  it('detects a recognizable section heading where present', () => {
    const chunks = chunkDocument(SAMPLE, { maxWords: 25, overlapWords: 5 });
    // Overlap can carry the tail of the previous sentence ("...sum insured...")
    // into the start of the next chunk, so pick the chunk that actually leads
    // with the EXCLUSIONS heading rather than any chunk merely containing it.
    const exclusionsChunk = chunks.find((c) => c.text.trim().startsWith('EXCLUSIONS'));
    expect(exclusionsChunk).toBeDefined();
    expect(exclusionsChunk.section).toMatch(/EXCLUSIONS/i);
  });

  it('returns an empty array for empty input rather than throwing', () => {
    expect(chunkDocument('')).toEqual([]);
    expect(chunkDocument(null)).toEqual([]);
  });
});
