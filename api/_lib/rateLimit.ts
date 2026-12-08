interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 15;

export function checkLocalRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
} {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const bucket = buckets.get(clientKey) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = bucket.timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
    buckets.set(clientKey, bucket);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(clientKey, bucket);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: MAX_REQUESTS_PER_WINDOW - bucket.timestamps.length,
  };
}

export function sanitizeSecretFromText(text: string, secrets: Array<string | undefined>): string {
  let clean = text;
  for (const s of secrets) {
    if (s && s.length > 4) {
      clean = clean.split(s).join('[REDACTED]');
    }
  }
  return clean;
}
