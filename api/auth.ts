import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  clearSessionCookie,
  getAuthenticatedUser,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  validateCredentialsInput,
  verifyPassword,
} from './_lib/auth.js';
import { getDb, isDatabaseConfigured } from './_lib/db.js';
import { checkLocalRateLimit } from './_lib/rateLimit.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const dbConfigured = isDatabaseConfigured();

  if (req.method === 'GET') {
    const user = getAuthenticatedUser(req);
    res.status(200).json({
      authenticated: Boolean(user),
      user: user ? { id: user.userId, username: user.username } : null,
      dbConfigured,
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
    string,
    unknown
  >;
  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'logout') {
    clearSessionCookie(req, res);
    res.status(200).json({ ok: true });
    return;
  }

  if (!dbConfigured) {
    res.status(503).json({
      error:
        'Neon Postgres database is not configured on this server (missing DATABASE_URL). Use Guest mode locally or connect Neon in Vercel Storage.',
      code: 'DB_NOT_CONFIGURED',
    });
    return;
  }

  const forwarded = req.headers['x-forwarded-for'];
  const clientIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : undefined) ||
    req.socket?.remoteAddress ||
    'unknown';
  const rate = checkLocalRateLimit(`auth:${clientIp}`);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many authentication attempts. Try again in ${rate.retryAfterSeconds}s.`,
    });
    return;
  }

  const cred = validateCredentialsInput(body.username, body.password);
  if (!cred.ok) {
    res.status(400).json({ error: cred.error });
    return;
  }

  try {
    const sql = await getDb();

    if (action === 'register') {
      const existing = await sql`
        SELECT id FROM apr_users WHERE username = ${cred.username} LIMIT 1
      `;
      if (existing.length > 0) {
        res.status(409).json({
          error: `Username "${cred.username}" is already taken. Please sign in or pick another username.`,
        });
        return;
      }

      const userId = crypto.randomUUID();
      const passwordHash = hashPassword(cred.password);
      await sql`
        INSERT INTO apr_users (id, username, password_hash)
        VALUES (${userId}, ${cred.username}, ${passwordHash})
      `;

      const token = signSessionToken(userId, cred.username);
      setSessionCookie(req, res, token);
      res.status(201).json({
        user: { id: userId, username: cred.username },
      });
      return;
    }

    if (action === 'login') {
      const rows = await sql`
        SELECT id, username, password_hash FROM apr_users
        WHERE username = ${cred.username}
        LIMIT 1
      `;
      const record = rows[0] as
        | { id: string; username: string; password_hash: string }
        | undefined;
      if (!record || !verifyPassword(cred.password, record.password_hash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const token = signSessionToken(record.id, record.username);
      setSessionCookie(req, res, token);
      res.status(200).json({
        user: { id: record.id, username: record.username },
      });
      return;
    }

    res.status(400).json({ error: 'Invalid auth action. Use "register", "login", or "logout".' });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Database authentication error.',
    });
  }
}
