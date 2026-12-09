import {
  LLMProviderError,
  type LLMAdapter,
  type LLMGenerationResult,
  type LLMProviderId,
  type LLMRepairRequest,
} from './types.js';
import { buildRepairSystemPrompt, buildRepairUserPrompt } from './prompts.js';
import { parseAndValidateLLMJson } from '../validation.js';
import { sanitizeSecretFromText } from '../rateLimit.js';

export interface OpenAICompatConfig {
  id: LLMProviderId;
  displayName: string;
  endpointUrl: string;
  defaultModel: string;
  envKeyName: string;
  requiresKey: boolean;
  supportsJsonObjectFormat: boolean;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
}

export class OpenAICompatAdapter implements LLMAdapter {
  public readonly id: LLMProviderId;
  private readonly cfg: OpenAICompatConfig;

  constructor(cfg: OpenAICompatConfig) {
    this.id = cfg.id;
    this.cfg = cfg;
  }

  async generateCandidates(request: LLMRepairRequest): Promise<LLMGenerationResult> {
    const started = Date.now();
    const requestedCount = request.candidateCount ?? 5;
    const model = request.model || this.cfg.defaultModel;

    const envKey = this.cfg.envKeyName ? process.env[this.cfg.envKeyName] : undefined;
    const apiKey = request.userApiKey || envKey;

    if (this.cfg.requiresKey && !apiKey) {
      throw new LLMProviderError(
        `No API key configured for ${this.cfg.displayName}. Set ${this.cfg.envKeyName} in server environment variables or provide your free-tier key in Settings.`,
        'MISSING_API_KEY',
        401
      );
    }

    const endpoint =
      this.id === 'custom' && request.customBaseUrl
        ? normalizeChatEndpoint(request.customBaseUrl)
        : this.cfg.endpointUrl;

    if (!endpoint) {
      throw new LLMProviderError(
        'Custom LLM endpoint URL is not configured. Set CUSTOM_LLM_BASE_URL or provide a URL in Settings.',
        'MISSING_API_KEY',
        400
      );
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.cfg.extraHeaders ?? {}),
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const sendRequest = async (useJsonFormat: boolean): Promise<Response> => {
      const payload: Record<string, unknown> = {
        model,
        temperature: 0.35,
        max_tokens: 4096,
        messages: [
          { role: 'system', content: buildRepairSystemPrompt(requestedCount) },
          { role: 'user', content: buildRepairUserPrompt(request, requestedCount) },
        ],
      };

      if (useJsonFormat) {
        payload.response_format = { type: 'json_object' };
      }

      const timeoutMs = this.cfg.timeoutMs ?? 45_000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        return await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new LLMProviderError(
            `${this.cfg.displayName} request timed out after ${timeoutMs / 1000}s.`,
            'TIMEOUT',
            504
          );
        }
        const msg = sanitizeSecretFromText(
          err instanceof Error ? err.message : 'Network failure',
          [apiKey]
        );
        throw new LLMProviderError(
          `Network error contacting ${this.cfg.displayName}: ${msg}`,
          'NETWORK_ERROR',
          502
        );
      } finally {
        clearTimeout(timer);
      }
    };

    let response = await sendRequest(this.cfg.supportsJsonObjectFormat);

    // Some models reject response_format: { type: 'json_object' } with HTTP 400; retry once without it.
    if (response.status === 400 && this.cfg.supportsJsonObjectFormat) {
      const preview = await response.clone().text().catch(() => '');
      if (/response_format|json_object|json_validate/i.test(preview)) {
        response = await sendRequest(false);
      }
    }

    if (response.status === 429) {
      const retryHeader = response.headers.get('retry-after');
      const retryAfter = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
      throw new LLMProviderError(
        `${this.cfg.displayName} free-tier rate limit reached (HTTP 429). Please wait and retry or switch providers.`,
        'RATE_LIMITED',
        429,
        Number.isFinite(retryAfter) ? retryAfter : 30
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new LLMProviderError(
        `Authentication failed for ${this.cfg.displayName} (HTTP ${response.status}). Verify your API key.`,
        'MISSING_API_KEY',
        401
      );
    }

    if (!response.ok) {
      const errBody = sanitizeSecretFromText(await response.text().catch(() => ''), [apiKey]).slice(
        0,
        300
      );
      throw new LLMProviderError(
        `${this.cfg.displayName} returned HTTP ${response.status}: ${errBody || response.statusText}`,
        'PROVIDER_UNAVAILABLE',
        502
      );
    }

    let jsonBody: Record<string, unknown>;
    try {
      jsonBody = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new LLMProviderError(
        `${this.cfg.displayName} returned a non-JSON HTTP payload.`,
        'INVALID_JSON',
        502
      );
    }

    const choices = Array.isArray(jsonBody.choices) ? jsonBody.choices : [];
    const firstChoice = choices[0] as Record<string, unknown> | undefined;
    const message = firstChoice?.message as Record<string, unknown> | undefined;
    const content = typeof message?.content === 'string' ? message.content : '';

    const { candidates, warnings } = parseAndValidateLLMJson(content, requestedCount);

    const usageObj = jsonBody.usage as Record<string, unknown> | undefined;
    const tokenUsage = usageObj
      ? {
          promptTokens:
            typeof usageObj.prompt_tokens === 'number' ? usageObj.prompt_tokens : undefined,
          completionTokens:
            typeof usageObj.completion_tokens === 'number' ? usageObj.completion_tokens : undefined,
          totalTokens: typeof usageObj.total_tokens === 'number' ? usageObj.total_tokens : undefined,
        }
      : undefined;

    return {
      provider: this.id,
      model,
      requestedCount,
      generatedCount: candidates.length,
      candidates,
      warnings,
      latencyMs: Date.now() - started,
      tokenUsage,
    };
  }
}

function normalizeChatEndpoint(baseOrFullUrl: string): string {
  const trimmed = baseOrFullUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  if (trimmed.endsWith('/v1')) {
    return `${trimmed}/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}
