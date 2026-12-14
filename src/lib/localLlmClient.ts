import type { BugAnalysisResult, ProviderTestResult, RawCandidatePatch } from '../types';
import { ApiClientError, type RepairApiResponse } from './apiClient';

/**
 * Detects whether a custom OpenAI-compatible URL targets the user's local machine.
 * On Vercel, localhost requests MUST run directly from the browser (never from Vercel's server).
 */
export function isLocalLoopbackUrl(urlString: string | undefined): boolean {
  if (!urlString?.trim()) return false;
  try {
    const parsed = new URL(urlString.trim());
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

function normalizeEndpoint(baseOrFullUrl: string, suffix: 'chat/completions' | 'models'): string {
  const trimmed = baseOrFullUrl.trim().replace(/\/+$/, '');
  if (suffix === 'chat/completions' && trimmed.endsWith('/chat/completions')) return trimmed;
  if (suffix === 'models' && trimmed.endsWith('/models')) return trimmed;
  const base = trimmed.replace(/\/chat\/completions$/, '').replace(/\/models$/, '');
  if (base.endsWith('/v1')) return `${base}/${suffix}`;
  return `${base}/v1/${suffix}`;
}

function buildBrowserRepairPrompt(params: {
  sourceCode: string;
  errorMessage?: string;
  testCases?: string;
  bugAnalysis: BugAnalysisResult;
  candidateCount: number;
}): { system: string; user: string } {
  const system = [
    'You are an automated Python program repair engine.',
    `Generate up to ${params.candidateCount} distinct, realistic candidate repairs for the provided Python program.`,
    'Return ONLY a valid JSON object matching this exact schema:',
    '{"candidates":[{"candidateId":"cand-1","identifiedIssue":"...","explanation":"...","reasonForFix":"...","repairedCode":"..."}]}',
    'Rules: complete runnable Python code in repairedCode, preserve original function names/signatures, no external non-stdlib dependencies.',
  ].join('\n');

  const parts = [
    `Generate ${params.candidateCount} candidate Python repairs.`,
    '--- ORIGINAL PYTHON CODE ---\n```python\n' + params.sourceCode + '\n```',
  ];
  if (params.errorMessage?.trim()) {
    parts.push('--- OBSERVED ERROR / TRACEBACK ---\n' + params.errorMessage.trim());
  }
  if (params.testCases?.trim()) {
    parts.push('--- PROVIDED TEST CASES ---\n```python\n' + params.testCases.trim() + '\n```');
  }
  parts.push(`--- STATIC PRE-ANALYSIS ---\n${params.bugAnalysis.summary}`);
  return { system, user: parts.join('\n\n') };
}

function parseBrowserLlmJson(rawText: string, requestedCount: number): {
  candidates: RawCandidatePatch[];
  warnings: string[];
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new ApiClientError('Local LLM returned an empty response.', 502, 'EMPTY_RESPONSE');
  }
  let jsonText = trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    jsonText = fenced[1].trim();
  } else {
    const first = trimmed.indexOf('{');
    const last = trimmed.lastIndexOf('}');
    if (first !== -1 && last > first) jsonText = trimmed.slice(first, last + 1);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new ApiClientError(
      `Local LLM returned invalid JSON: ${err instanceof Error ? err.message : 'Parse error'}`,
      502,
      'INVALID_JSON'
    );
  }
  const rawCands = (parsed as Record<string, unknown>)?.candidates;
  if (!Array.isArray(rawCands) || rawCands.length === 0) {
    throw new ApiClientError(
      'Local LLM JSON response did not include any candidates.',
      502,
      'INVALID_JSON'
    );
  }
  const warnings: string[] = [];
  const candidates: RawCandidatePatch[] = [];
  rawCands.slice(0, requestedCount).forEach((item, idx) => {
    const obj = item as Record<string, unknown>;
    const code = typeof obj?.repairedCode === 'string' ? obj.repairedCode.trimEnd() : '';
    if (!code.trim()) {
      warnings.push(`Candidate #${idx + 1} had empty repairedCode and was discarded.`);
      return;
    }
    candidates.push({
      candidateId:
        typeof obj.candidateId === 'string' && obj.candidateId.trim()
          ? obj.candidateId.trim()
          : `cand-${candidates.length + 1}`,
      repairedCode: code,
      identifiedIssue:
        typeof obj.identifiedIssue === 'string' && obj.identifiedIssue.trim()
          ? obj.identifiedIssue.trim()
          : 'Not specified by local LLM.',
      explanation:
        typeof obj.explanation === 'string' && obj.explanation.trim()
          ? obj.explanation.trim()
          : 'Not specified by local LLM.',
      reasonForFix:
        typeof obj.reasonForFix === 'string' && obj.reasonForFix.trim()
          ? obj.reasonForFix.trim()
          : 'Not specified by local LLM.',
    });
  });

  if (candidates.length === 0) {
    throw new ApiClientError('All returned local candidates were incomplete.', 502, 'INVALID_JSON');
  }
  if (candidates.length < requestedCount) {
    warnings.push(
      `Local model generated ${candidates.length} of ${requestedCount} requested candidates.`
    );
  }
  return { candidates, warnings };
}

export async function testLocalBrowserEndpoint(
  baseUrl: string,
  apiKey?: string
): Promise<ProviderTestResult> {
  const url = normalizeEndpoint(baseUrl, 'models');
  const headers: Record<string, string> = {};
  if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status === 401 || res.status === 403 ? 'invalid_key' : 'connection_failed',
        latencyMs,
        mode: 'browser_local',
        message: `Local endpoint returned HTTP ${res.status}.`,
      };
    }
    return {
      ok: true,
      status: 'connected',
      latencyMs,
      mode: 'browser_local',
      message: `Connected directly from browser to local model server (${latencyMs} ms).`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'connection_failed',
      mode: 'browser_local',
      message: `Browser could not reach ${url} (${
        err instanceof Error ? err.message : 'CORS or connection refused'
      }). For Ollama, ensure it is running and OLLAMA_ORIGINS="*" (or your site origin) is enabled.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function requestLocalBrowserCandidates(params: {
  baseUrl: string;
  model: string;
  sourceCode: string;
  errorMessage?: string;
  testCases?: string;
  bugAnalysis: BugAnalysisResult;
  candidateCount: number;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<RepairApiResponse> {
  const started = Date.now();
  const endpoint = normalizeEndpoint(params.baseUrl, 'chat/completions');
  const prompts = buildBrowserRepairPrompt({
    sourceCode: params.sourceCode,
    errorMessage: params.errorMessage,
    testCases: params.testCases,
    bugAnalysis: params.bugAnalysis,
    candidateCount: params.candidateCount,
  });

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey?.trim()) headers.Authorization = `Bearer ${params.apiKey.trim()}`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: params.signal,
      body: JSON.stringify({
        model: params.model,
        temperature: 0.35,
        messages: [
          { role: 'system', content: prompts.system },
          { role: 'user', content: prompts.user },
        ],
      }),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('Repair request cancelled.', 499, 'CANCELLED');
    }
    throw new ApiClientError(
      `Browser could not reach local LLM at ${endpoint}. Check that Ollama/LM Studio is running and CORS allows this origin.`,
      502,
      'NETWORK_ERROR'
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new ApiClientError(
      `Local LLM endpoint returned HTTP ${res.status}: ${errText.slice(0, 200)}`,
      res.status,
      'PROVIDER_UNAVAILABLE'
    );
  }

  const json = (await res.json()) as Record<string, unknown>;
  const choices = Array.isArray(json.choices) ? json.choices : [];
  const first = choices[0] as Record<string, unknown> | undefined;
  const msg = first?.message as Record<string, unknown> | undefined;
  const content = typeof msg?.content === 'string' ? msg.content : '';
  const { candidates, warnings } = parseBrowserLlmJson(content, params.candidateCount);

  return {
    provider: 'custom',
    model: params.model,
    requestedCount: params.candidateCount,
    generatedCount: candidates.length,
    candidates,
    warnings,
    latencyMs: Date.now() - started,
  };
}
