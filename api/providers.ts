import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getProviderCatalog } from './_lib/llm/adapter.js';
import type { LLMProviderId, ProviderModelOption } from './_lib/llm/types.js';

const NON_CHAT_MODEL_PATTERN = /whisper|orpheus|prompt-guard|safeguard|tts|playai|guard/i;

async function fetchActiveGroqModels(apiKey: string): Promise<ProviderModelOption[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{ id?: string; active?: boolean; context_window?: number }>;
    };
    const items = (json.data ?? [])
      .filter((m) => m.id && m.active !== false && !NON_CHAT_MODEL_PATTERN.test(m.id))
      .map((m) => ({
        id: m.id!,
        label: m.id!,
        contextWindow: m.context_window ?? 131072,
        notes: 'Live active model reported by Groq API.',
      }));

    if (items.length === 0) return null;

    const priorityOrder = ['openai/gpt-oss-120b', 'qwen/', 'openai/gpt-oss-20b', 'llama'];
    items.sort((a, b) => {
      const rank = (id: string) => {
        const idx = priorityOrder.findIndex((p) => id.includes(p));
        return idx === -1 ? 99 : idx;
      };
      const diff = rank(a.id) - rank(b.id);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
    return items;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function handleConnectionTest(req: VercelRequest, res: VercelResponse): Promise<void> {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
    string,
    unknown
  >;
  const provider = (typeof body.provider === 'string' ? body.provider : 'groq') as LLMProviderId;
  const headerKey = req.headers['x-provider-api-key'];
  const userKey = typeof headerKey === 'string' && headerKey.trim() ? headerKey.trim() : undefined;
  const customBaseUrl =
    typeof body.customBaseUrl === 'string' ? body.customBaseUrl.trim() : undefined;

  const envKeyMap: Record<LLMProviderId, string | undefined> = {
    groq: process.env.GROQ_API_KEY?.trim(),
    openrouter: process.env.OPENROUTER_API_KEY?.trim(),
    mistral: process.env.MISTRAL_API_KEY?.trim(),
    custom: process.env.CUSTOM_LLM_API_KEY?.trim(),
  };

  const apiKey = userKey || envKeyMap[provider];
  if (provider !== 'custom' && !apiKey) {
    res.status(200).json({
      ok: false,
      status: 'not_configured',
      mode: 'server',
      message: `No API key configured for ${provider}. Add a server env var or session key in Settings.`,
    });
    return;
  }

  let modelsUrl = '';
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  if (provider === 'groq') modelsUrl = 'https://api.groq.com/openai/v1/models';
  else if (provider === 'openrouter') modelsUrl = 'https://openrouter.ai/api/v1/models';
  else if (provider === 'mistral') modelsUrl = 'https://api.mistral.ai/v1/models';
  else {
    const base = customBaseUrl || process.env.CUSTOM_LLM_BASE_URL?.trim() || '';
    if (!base) {
      res.status(200).json({
        ok: false,
        status: 'not_configured',
        mode: 'server',
        message: 'Custom OpenAI-compatible base URL is not configured.',
      });
      return;
    }
    const cleanBase = base.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
    modelsUrl = cleanBase.endsWith('/v1') ? `${cleanBase}/models` : `${cleanBase}/v1/models`;
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await fetch(modelsUrl, { method: 'GET', headers, signal: controller.signal });
    const latencyMs = Date.now() - started;

    if (r.status === 401 || r.status === 403) {
      res.status(200).json({
        ok: false,
        status: 'invalid_key',
        latencyMs,
        mode: 'server',
        message: `Authentication rejected (HTTP ${r.status}). Verify your API key.`,
      });
      return;
    }
    if (r.status === 429) {
      res.status(200).json({
        ok: false,
        status: 'rate_limited',
        latencyMs,
        mode: 'server',
        message: 'Provider returned HTTP 429 (Rate Limited).',
      });
      return;
    }
    if (!r.ok) {
      res.status(200).json({
        ok: false,
        status: 'connection_failed',
        latencyMs,
        mode: 'server',
        message: `Provider returned HTTP ${r.status}.`,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      status: 'connected',
      latencyMs,
      mode: 'server',
      message: `Connected cleanly (${latencyMs} ms).`,
    });
  } catch (err) {
    res.status(200).json({
      ok: false,
      status: 'connection_failed',
      mode: 'server',
      message: err instanceof Error ? err.message : 'Network error during connection test.',
    });
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'POST') {
    await handleConnectionTest(req, res);
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  // Only returns metadata and boolean configuration flags — never returns API keys.
  const providers = getProviderCatalog();

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const liveModels = await fetchActiveGroqModels(groqKey);
    const groqMeta = providers.find((p) => p.id === 'groq');
    if (groqMeta && liveModels && liveModels.length > 0) {
      groqMeta.models = liveModels;
      if (!liveModels.some((m) => m.id === groqMeta.defaultModel)) {
        groqMeta.defaultModel = liveModels[0].id;
      }
    }
  }

  res.status(200).json({ providers });
}
