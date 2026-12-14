import { describe, expect, it } from 'vitest';
import { isLocalLoopbackUrl } from '../src/lib/localLlmClient';

describe('Local LLM Loopback Detection', () => {
  it('identifies localhost and loopback URLs for direct browser routing', () => {
    expect(isLocalLoopbackUrl('http://localhost:11434/v1')).toBe(true);
    expect(isLocalLoopbackUrl('http://127.0.0.1:1234/v1')).toBe(true);
    expect(isLocalLoopbackUrl('http://[::1]:11434/v1')).toBe(true);
  });

  it('keeps remote endpoints routed through backend serverless functions', () => {
    expect(isLocalLoopbackUrl('https://my-private-llm.company.com/v1')).toBe(false);
    expect(isLocalLoopbackUrl('')).toBe(false);
    expect(isLocalLoopbackUrl('not-a-url')).toBe(false);
  });
});
