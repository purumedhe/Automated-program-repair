import type {
  AuthUser,
  BugAnalysisResult,
  LLMProviderId,
  ProviderMetadata,
  ProviderTestResult,
  RawCandidatePatch,
  RepairSession,
} from '../types';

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

export async function fetchAuthState(): Promise<{
  authenticated: boolean;
  user: AuthUser | null;
  dbConfigured: boolean;
}> {
  const res = await fetch('/api/auth', { method: 'GET', credentials: 'same-origin' });
  if (!res.ok) {
    return { authenticated: false, user: null, dbConfigured: false };
  }
  return (await res.json()) as {
    authenticated: boolean;
    user: AuthUser | null;
    dbConfigured: boolean;
  };
}

export async function registerUser(username: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'register', username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) {
    throw new ApiClientError(data.error || 'Registration failed.', res.status, 'AUTH_ERROR');
  }
  return data.user;
}

export async function loginUser(username: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
  if (!res.ok || !data.user) {
    throw new ApiClientError(data.error || 'Invalid username or password.', res.status, 'AUTH_ERROR');
  }
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await fetch('/api/auth', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'logout' }),
  }).catch(() => undefined);
}

export async function fetchNeonSessions(): Promise<RepairSession[]> {
  const res = await fetch('/api/sessions', { method: 'GET', credentials: 'same-origin' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiClientError(data.error || 'Failed to load sessions.', res.status, 'SESSION_ERROR');
  }
  const data = (await res.json()) as { sessions: RepairSession[] };
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function saveNeonSession(session: RepairSession): Promise<void> {
  const res = await fetch('/api/sessions', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiClientError(data.error || 'Failed to save session to Neon.', res.status, 'SESSION_ERROR');
  }
}

export async function deleteNeonSession(id: string): Promise<void> {
  const res = await fetch(`/api/sessions?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new ApiClientError('Failed to delete session.', res.status, 'SESSION_ERROR');
  }
}

export async function clearAllNeonSessions(): Promise<void> {
  const res = await fetch('/api/sessions?all=true', {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new ApiClientError('Failed to clear sessions.', res.status, 'SESSION_ERROR');
  }
}

export async function testProviderConnection(params: {
  provider: LLMProviderId;
  userApiKey?: string;
  customBaseUrl?: string;
}): Promise<ProviderTestResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.userApiKey?.trim()) {
    headers['x-provider-api-key'] = params.userApiKey.trim();
  }
  const res = await fetch('/api/providers', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      provider: params.provider,
      customBaseUrl: params.customBaseUrl,
    }),
  });
  if (!res.ok) {
    return {
      ok: false,
      status: 'connection_failed',
      mode: 'server',
      message: `Connection test returned HTTP ${res.status}.`,
    };
  }
  return (await res.json()) as ProviderTestResult;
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
  signal?: AbortSignal;
}): Promise<RepairApiResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.userApiKey?.trim()) {
    headers['x-provider-api-key'] = params.userApiKey.trim();
  }

  let res: Response;
  try {
    res = await fetch('/api/repair', {
      method: 'POST',
      headers,
      signal: params.signal,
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
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('Repair cancelled by user.', 499, 'CANCELLED');
    }
    throw err;
  }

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
