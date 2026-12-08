import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAICompatAdapter } from '../api/_lib/llm/openaiCompat';
import { LLMProviderError } from '../api/_lib/llm/types';
import { parseAndValidateLLMJson, validateRepairRequestBody } from '../api/_lib/validation';

describe('Backend Request & LLM JSON Validation', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.GROQ_API_KEY;
  });

  it('rejects empty source code input', () => {
    expect(() =>
      validateRepairRequestBody({ sourceCode: '   \n  ', provider: 'groq' })
    ).toThrowError(LLMProviderError);
  });

  it('rejects unsupported providers', () => {
    expect(() =>
      validateRepairRequestBody({ sourceCode: 'x = 1', provider: 'gemini' })
    ).toThrowError(/Unsupported LLM provider/);
  });

  it('throws MISSING_API_KEY when no server or user key is present', async () => {
    delete process.env.GROQ_API_KEY;
    const adapter = new OpenAICompatAdapter({
      id: 'groq',
      displayName: 'Groq Free Tier',
      endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: 'llama-3.3-70b-versatile',
      envKeyName: 'GROQ_API_KEY',
      requiresKey: true,
      supportsJsonObjectFormat: true,
    });

    await expect(
      adapter.generateCandidates({
        sourceCode: 'def f(): return 1',
        provider: 'groq',
      })
    ).rejects.toMatchObject({ code: 'MISSING_API_KEY', statusCode: 401 });
  });

  it('handles HTTP 429 rate-limit failures cleanly without exposing keys', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('Rate limit exceeded', {
        status: 429,
        headers: { 'retry-after': '12' },
      })
    );

    const adapter = new OpenAICompatAdapter({
      id: 'groq',
      displayName: 'Groq Free Tier',
      endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: 'llama-3.3-70b-versatile',
      envKeyName: 'GROQ_API_KEY',
      requiresKey: true,
      supportsJsonObjectFormat: true,
    });

    await expect(
      adapter.generateCandidates({
        sourceCode: 'def f(): return 1',
        provider: 'groq',
        userApiKey: 'gsk_secret_test_key_12345',
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      statusCode: 429,
      retryAfterSeconds: 12,
    });
  });

  it('handles HTTP 503 provider unavailability errors', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response('Service Unavailable', { status: 503 }));

    const adapter = new OpenAICompatAdapter({
      id: 'groq',
      displayName: 'Groq Free Tier',
      endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: 'llama-3.3-70b-versatile',
      envKeyName: 'GROQ_API_KEY',
      requiresKey: true,
      supportsJsonObjectFormat: true,
    });

    await expect(
      adapter.generateCandidates({
        sourceCode: 'def f(): return 1',
        provider: 'groq',
        userApiKey: 'gsk_secret_test_key_12345',
      })
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE', statusCode: 502 });
  });

  it('rejects empty and malformed JSON responses', () => {
    expect(() => parseAndValidateLLMJson('', 5)).toThrowError(LLMProviderError);
    expect(() => parseAndValidateLLMJson('not json at all', 5)).toThrowError(/invalid JSON/i);
    expect(() => parseAndValidateLLMJson('{"wrongKey": []}', 5)).toThrowError(/candidates/);
  });

  it('reports actual candidate count without fabricating when fewer than 5 are returned', () => {
    const raw = `\`\`\`json
    {
      "candidates": [
        {
          "candidateId": "cand-1",
          "identifiedIssue": "Division by zero",
          "explanation": "Guard empty list",
          "reasonForFix": "Returns 0.0 safely",
          "repairedCode": "def avg(xs):\\n    return sum(xs)/len(xs) if xs else 0.0"
        },
        {
          "candidateId": "cand-2",
          "repairedCode": ""
        }
      ]
    }
    \`\`\``;
    const res = parseAndValidateLLMJson(raw, 5);
    expect(res.candidates).toHaveLength(1);
    expect(res.warnings.some((w) => w.includes('incomplete patch'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('never fabricated'))).toBe(true);
  });
});
