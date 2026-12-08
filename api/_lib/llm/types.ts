export type LLMProviderId = 'groq' | 'openrouter' | 'mistral' | 'custom';

export interface ProviderModelOption {
  id: string;
  label: string;
  contextWindow: number;
  notes: string;
}

export interface ProviderMetadata {
  id: LLMProviderId;
  name: string;
  tierDescription: string;
  rateLimitSummary: string;
  requiresKey: boolean;
  keyEnvVar: string;
  docsUrl: string;
  defaultModel: string;
  models: ProviderModelOption[];
  serverKeyConfigured: boolean;
  privacyNote: string;
}

export interface BugAnalysisContext {
  syntaxErrors: Array<{ line: number; column: number; message: string }>;
  functions: string[];
  classes: string[];
  imports: string[];
  likelyLocation?: string;
  summary: string;
}

export interface LLMRepairRequest {
  sourceCode: string;
  errorMessage?: string;
  testCases?: string;
  bugContext?: BugAnalysisContext;
  provider: LLMProviderId;
  model?: string;
  candidateCount?: number;
  /** Optional user-supplied free-tier key passed over HTTPS header/body; never logged or returned. */
  userApiKey?: string;
  /** Optional custom OpenAI-compatible base URL when provider === 'custom'. */
  customBaseUrl?: string;
}

export interface RawCandidatePatch {
  candidateId: string;
  repairedCode: string;
  explanation: string;
  identifiedIssue: string;
  reasonForFix: string;
}

export interface LLMGenerationResult {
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

export class LLMProviderError extends Error {
  public readonly statusCode: number;
  public readonly code:
    | 'MISSING_API_KEY'
    | 'RATE_LIMITED'
    | 'PROVIDER_UNAVAILABLE'
    | 'INVALID_JSON'
    | 'EMPTY_RESPONSE'
    | 'TIMEOUT'
    | 'NETWORK_ERROR'
    | 'INVALID_REQUEST';
  public readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    code: LLMProviderError['code'],
    statusCode = 502,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'LLMProviderError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface LLMAdapter {
  readonly id: LLMProviderId;
  generateCandidates(request: LLMRepairRequest): Promise<LLMGenerationResult>;
}
