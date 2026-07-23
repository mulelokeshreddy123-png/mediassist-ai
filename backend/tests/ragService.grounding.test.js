const { answerInsuranceQuestion, isLLMConfigured } = require('../services/ragService');

describe('ragService.answerInsuranceQuestion — grounding guardrails', () => {
  it('refuses to answer (without ever calling an LLM) when nothing was retrieved', async () => {
    const result = await answerInsuranceQuestion({ question: 'What is my sum insured?', retrievedChunks: [] });
    expect(result.groundedness).toBe('no_relevant_context');
    expect(result.citations).toEqual([]);
    expect(result.answer.toLowerCase()).toMatch(/couldn't find|could not find/);
  });

  it('returns a clearly-marked stub (not a silent failure) when no LLM provider is configured', async () => {
    const originalProvider = process.env.LLM_PROVIDER;
    const originalKey = process.env.LLM_API_KEY;
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_API_KEY;

    expect(isLLMConfigured()).toBe(false);

    const result = await answerInsuranceQuestion({
      question: 'What is my room rent limit?',
      retrievedChunks: [{ text: 'Room rent is capped at 5000/day.', page: 2, sourceLabel: 'Test Policy', section: 'ROOM RENT' }]
    });

    expect(result.stub).toBe(true);
    expect(result.groundedness).toBe('stub');
    expect(result.citations.length).toBe(1);
    expect(result.citations[0].sourceLabel).toBe('Test Policy');

    if (originalProvider) process.env.LLM_PROVIDER = originalProvider; else delete process.env.LLM_PROVIDER;
    if (originalKey) process.env.LLM_API_KEY = originalKey; else delete process.env.LLM_API_KEY;
  });

  it('considers itself configured when LLM_PROVIDER=ollama, even with no API key', () => {
    const originalProvider = process.env.LLM_PROVIDER;
    process.env.LLM_PROVIDER = 'ollama';
    expect(isLLMConfigured()).toBe(true);
    if (originalProvider) process.env.LLM_PROVIDER = originalProvider; else delete process.env.LLM_PROVIDER;
  });
});
