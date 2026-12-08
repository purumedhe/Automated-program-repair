import { OpenAICompatAdapter } from './openaiCompat.js';
import type { LLMAdapter, LLMProviderId, ProviderMetadata } from './types.js';

export function getProviderCatalog(): ProviderMetadata[] {
  return [
    {
      id: 'groq',
      name: 'Groq Free Tier',
      tierDescription: 'Free API tier (no credit card required). Ultra-fast open-weight inference.',
      rateLimitSummary: '~30 RPM, ~1,000 RPD, ~6,000–12,000 TPM depending on model.',
      requiresKey: true,
      keyEnvVar: 'GROQ_API_KEY',
      docsUrl: 'https://console.groq.com/keys',
      defaultModel: 'llama-3.3-70b-versatile',
      serverKeyConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
      privacyNote:
        'Submitted code and tracebacks are transmitted to Groq Cloud API servers for inference.',
      models: [
        {
          id: 'llama-3.3-70b-versatile',
          label: 'Llama 3.3 70B Versatile (Recommended)',
          contextWindow: 128000,
          notes: 'Strong Python reasoning and reliable JSON output on Groq free tier.',
        },
        {
          id: 'qwen/qwen3-32b',
          label: 'Qwen 3 32B',
          contextWindow: 131072,
          notes: 'Strong algorithmic & code synthesis performance.',
        },
        {
          id: 'llama-3.1-8b-instant',
          label: 'Llama 3.1 8B Instant',
          contextWindow: 128000,
          notes: 'Higher free-tier token allowance and lowest latency.',
        },
      ],
    },
    {
      id: 'openrouter',
      name: 'OpenRouter (:free models)',
      tierDescription:
        'Free API tier for :free model routes (no credit card required). Unified gateway.',
      rateLimitSummary: '20 RPM, 50 RPD on default free tier (subject to upstream queueing).',
      requiresKey: true,
      keyEnvVar: 'OPENROUTER_API_KEY',
      docsUrl: 'https://openrouter.ai/keys',
      defaultModel: 'qwen/qwen3-coder:free',
      serverKeyConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      privacyNote:
        'Submitted code is routed via OpenRouter to third-party open-weight inference providers.',
      models: [
        {
          id: 'qwen/qwen3-coder:free',
          label: 'Qwen 3 Coder (:free)',
          contextWindow: 262000,
          notes: 'Dedicated open-weight coding model on OpenRouter free route.',
        },
        {
          id: 'meta-llama/llama-3.3-70b-instruct:free',
          label: 'Llama 3.3 70B Instruct (:free)',
          contextWindow: 131072,
          notes: 'General-purpose 70B model on OpenRouter free tier.',
        },
        {
          id: 'mistralai/devstral-2512:free',
          label: 'Mistral Devstral (:free)',
          contextWindow: 128000,
          notes: 'Software engineering oriented free route when available.',
        },
      ],
    },
    {
      id: 'mistral',
      name: 'Mistral La Plateforme (Experiment Tier)',
      tierDescription: 'Free Experiment plan (no credit card; phone verification may apply).',
      rateLimitSummary: 'Rate-limited Experiment plan; free-tier prompts may be used per Mistral terms.',
      requiresKey: true,
      keyEnvVar: 'MISTRAL_API_KEY',
      docsUrl: 'https://console.mistral.ai/api-keys',
      defaultModel: 'codestral-latest',
      serverKeyConfigured: Boolean(process.env.MISTRAL_API_KEY?.trim()),
      privacyNote:
        'Submitted code is sent to Mistral AI servers; Experiment tier may allow training unless opted out.',
      models: [
        {
          id: 'codestral-latest',
          label: 'Codestral Latest',
          contextWindow: 256000,
          notes: 'Mistral code-specialized model for Python repair.',
        },
        {
          id: 'mistral-small-latest',
          label: 'Mistral Small Latest',
          contextWindow: 128000,
          notes: 'Lightweight model with lower token footprint.',
        },
      ],
    },
    {
      id: 'custom',
      name: 'Custom OpenAI-Compatible (Local / Self-Hosted)',
      tierDescription:
        'Connect to any free local or self-hosted OpenAI-compatible server (e.g., Ollama, LM Studio).',
      rateLimitSummary: 'Depends on your local hardware or self-hosted endpoint.',
      requiresKey: false,
      keyEnvVar: 'CUSTOM_LLM_API_KEY',
      docsUrl: 'https://ollama.com/',
      defaultModel: process.env.CUSTOM_LLM_MODEL || 'qwen2.5-coder:7b',
      serverKeyConfigured: Boolean(process.env.CUSTOM_LLM_BASE_URL?.trim()),
      privacyNote:
        'When pointed to localhost (e.g., Ollama), code stays on your own machine.',
      models: [
        {
          id: process.env.CUSTOM_LLM_MODEL || 'qwen2.5-coder:7b',
          label: process.env.CUSTOM_LLM_MODEL || 'qwen2.5-coder:7b (Ollama)',
          contextWindow: 32768,
          notes: 'Local or self-hosted OpenAI-compatible model.',
        },
      ],
    },
  ];
}

export function createLLMAdapter(providerId: LLMProviderId): LLMAdapter {
  switch (providerId) {
    case 'groq':
      return new OpenAICompatAdapter({
        id: 'groq',
        displayName: 'Groq Free Tier',
        endpointUrl: 'https://api.groq.com/openai/v1/chat/completions',
        defaultModel: 'llama-3.3-70b-versatile',
        envKeyName: 'GROQ_API_KEY',
        requiresKey: true,
        supportsJsonObjectFormat: true,
      });
    case 'openrouter':
      return new OpenAICompatAdapter({
        id: 'openrouter',
        displayName: 'OpenRouter Free Tier',
        endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
        defaultModel: 'qwen/qwen3-coder:free',
        envKeyName: 'OPENROUTER_API_KEY',
        requiresKey: true,
        supportsJsonObjectFormat: false, // Some :free routes reject response_format
        extraHeaders: {
          'HTTP-Referer': 'https://ai-driven-automated-program-repair.vercel.app',
          'X-Title': 'AI-Driven Automated Program Repair Platform',
        },
      });
    case 'mistral':
      return new OpenAICompatAdapter({
        id: 'mistral',
        displayName: 'Mistral La Plateforme',
        endpointUrl: 'https://api.mistral.ai/v1/chat/completions',
        defaultModel: 'codestral-latest',
        envKeyName: 'MISTRAL_API_KEY',
        requiresKey: true,
        supportsJsonObjectFormat: true,
      });
    case 'custom':
      return new OpenAICompatAdapter({
        id: 'custom',
        displayName: 'Custom OpenAI-Compatible Endpoint',
        endpointUrl: process.env.CUSTOM_LLM_BASE_URL || '',
        defaultModel: process.env.CUSTOM_LLM_MODEL || 'qwen2.5-coder:7b',
        envKeyName: 'CUSTOM_LLM_API_KEY',
        requiresKey: false,
        supportsJsonObjectFormat: false,
      });
  }
}
