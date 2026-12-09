import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getProviderCatalog } from './_lib/llm/adapter.js';
import type { ProviderModelOption } from './_lib/llm/types.js';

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

    // Prioritize strong coding / general models first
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

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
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
