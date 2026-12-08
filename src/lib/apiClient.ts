import type { BugAnalysisResult, LLMProviderId, ProviderMetadata, RawCandidatePatch } from '../types';

export interface RepairApiResponse {
  provider: LLMProviderId;
  model: string;
  requestedCount: number;
  generatedCount: number;
  candidates: RawCandidatePatch[];
  warnings: string[];
  latencyMs: number;
  tokenUsage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, code: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function fetchProviderCatalog(): Promise<ProviderMetadata[]> {
  const res = await fetch('/api/providers', { method: 'GET' });
  if (!res.ok) {
    throw new ApiClientError('Failed to fetch LLM provider status.', res.status, 'PROVIDER_UNAVAILABLE');
  }
  const data = (await res.json()) as { providers: ProviderMetadata[] };
  return data.providers;
}

export async function fetchApiHealth(): Promise<{ status: string; timestamp: string }> {
  const res = await fetch('/api/health', { method: 'GET' });
  if (!res.ok) {
    throw new ApiClientError('API health check failed.', res.status, 'PROVIDER_UNAVAILABLE');
  }
  return (await res.json()) as { status: string; timestamp: string };
}

export async function requestCandidatePatches(params: {
  sourceCode: string;
  errorMessage?: string;
  testCases?: string;
  bugAnalysis: BugAnalysisResult;
  provider: LLMProviderId;
  model?: string;
  candidateCount?: number;
  userApiKey?: string;
  customBaseUrl?: string;
}): Promise<RepairApiResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.userApiKey?.trim()) {
    headers['x-provider-api-key'] = params.userApiKey.trim();
  }

  const res = await fetch('/api/repair', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sourceCode: params.sourceCode,
      errorMessage: params.errorMessage,
      testCases: params.testCases,
      provider: params.provider,
      model: params.model,
      candidateCount: params.candidateCount ?? 5,
      customBaseUrl: params.customBaseUrl,
      bugContext: {
        syntaxErrors: params.bugAnalysis.syntaxErrors.map((e) => ({
          line: e.line,
          column: e.column,
          message: e.message,
        })),
        functions: params.bugAnalysis.functions.map((f) => f.name),
        classes: params.bugAnalysis.classes.map((c) => c.name),
        imports: params.bugAnalysis.imports,
        likelyLocation: params.bugAnalysis.likelyLocation,
        summary: params.bugAnalysis.summary,
      },
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiClientError(
      typeof payload.error === 'string' ? payload.error : `Repair API failed (HTTP ${res.status})`,
      res.status,
      typeof payload.code === 'string' ? payload.code : 'PROVIDER_UNAVAILABLE',
      typeof payload.retryAfterSeconds === 'number' ? payload.retryAfterSeconds : undefined
    );
  }

  return payload as unknown as RepairApiResponse;
}
