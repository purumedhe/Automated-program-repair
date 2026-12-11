import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export const SESSION_COOKIE_NAME = 'apr_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionTokenPayload {
  userId: string;
  username: string;
  exp: number;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateCredentialsInput(
  usernameRaw: unknown,
  passwordRaw: unknown
): { ok: true; username: string; password: string } | { ok: false; error: string } {
  const username = typeof usernameRaw === 'string' ? normalizeUsername(usernameRaw) : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    return {
      ok: false,
      error: 'Username must be 3–32 characters using letters, numbers, "_", ".", or "-".',
    };
  }
  if (password.length < 6 || password.length > 128) {
    return {
      ok: false,
      error: 'Password must be between 6 and 128 characters.',
    };
  }
  return { ok: true, username, password };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function getSigningSecret(): Buffer {
  const explicit = process.env.AUTH_SECRET?.trim();
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const dbFallback =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim();
  if (dbFallback) {
    return crypto.createHash('sha256').update(`apr-session-key:${dbFallback}`).digest();
  }
  // Ephemeral fallback for local unit tests without env vars
  return crypto.createHash('sha256').update('apr-local-ephemeral-dev').digest();
}

export function signSessionToken(userId: string, username: string): string {
  const payload: SessionTokenPayload = {
    userId,
    username,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined): SessionTokenPayload | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedPayload = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (!parsed.userId || !parsed.username || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export function getAuthenticatedUser(req: VercelRequest): SessionTokenPayload | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

export function setSessionCookie(req: VercelRequest, res: VercelResponse, token: string): void {
  const isHttps =
    Boolean(process.env.VERCEL) || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: VercelRequest, res: VercelResponse): void {
  const isHttps =
    Boolean(process.env.VERCEL) || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
