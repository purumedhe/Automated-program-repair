import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createLLMAdapter } from './_lib/llm/adapter.js';
import { LLMProviderError } from './_lib/llm/types.js';
import { checkLocalRateLimit } from './_lib/rateLimit.js';
import { validateRepairRequestBody } from './_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({
      error: 'Method not allowed. Use POST /api/repair.',
      code: 'INVALID_REQUEST',
    });
    return;
  }

  const forwarded = req.headers['x-forwarded-for'];
  const clientIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : undefined) ||
    req.socket?.remoteAddress ||
    'unknown';

  const rateStatus = checkLocalRateLimit(clientIp);
  if (!rateStatus.allowed) {
    res.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
    res.status(429).json({
      error: `Too many repair requests from this client. Please retry in ${rateStatus.retryAfterSeconds}s.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: rateStatus.retryAfterSeconds,
    });
    return;
  }

  try {
    const validated = validateRepairRequestBody(req.body);
    const headerKey = req.headers['x-provider-api-key'];
    if (typeof headerKey === 'string' && headerKey.trim() && !validated.userApiKey) {
      validated.userApiKey = headerKey.trim();
    }

    const adapter = createLLMAdapter(validated.provider);
    const result = await adapter.generateCandidates(validated);

    res.status(200).json(result);
  } catch (err) {
    if (err instanceof LLMProviderError) {
      if (err.retryAfterSeconds) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryAfterSeconds: err.retryAfterSeconds,
      });
      return;
    }

    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected server error during repair generation.',
      code: 'PROVIDER_UNAVAILABLE',
    });
  }
}
