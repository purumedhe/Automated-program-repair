import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getProviderCatalog } from './_lib/llm/adapter.js';

export default function handler(req: VercelRequest, res: VercelResponse): void {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  // Only returns metadata and boolean configuration flags — never returns API keys.
  const providers = getProviderCatalog();
  res.status(200).json({ providers });
}
