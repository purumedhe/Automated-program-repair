import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthenticatedUser } from './_lib/auth.js';
import { getDb, isDatabaseConfigured } from './_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!isDatabaseConfigured()) {
    res.status(503).json({
      error: 'Neon Postgres is not configured on this server.',
      code: 'DB_NOT_CONFIGURED',
    });
    return;
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  try {
    const sql = await getDb();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT payload FROM apr_repair_sessions
        WHERE user_id = ${user.userId}
        ORDER BY created_at DESC
        LIMIT 50
      `;
      const sessions = rows.map((r) => (r as { payload: unknown }).payload);
      res.status(200).json({ sessions });
      return;
    }

    if (req.method === 'POST') {
      const body = req.body as Record<string, unknown> | undefined;
      const sessionObj =
        body && typeof body.session === 'object' && body.session !== null
          ? (body.session as Record<string, unknown>)
          : body;

      const id = typeof sessionObj?.id === 'string' ? sessionObj.id : '';
      const title =
        typeof sessionObj?.title === 'string' ? sessionObj.title : 'Python Repair Session';
      const createdAt =
        typeof sessionObj?.createdAt === 'string'
          ? sessionObj.createdAt
          : new Date().toISOString();

      if (!id) {
        res.status(400).json({ error: 'Missing session id.' });
        return;
      }

      const payloadToStore = { ...sessionObj, storageBackend: 'neon' };
      await sql`
        INSERT INTO apr_repair_sessions (id, user_id, title, created_at, payload)
        VALUES (${id}, ${user.userId}, ${title}, ${createdAt}::timestamptz, ${JSON.stringify(payloadToStore)}::jsonb)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          payload = EXCLUDED.payload
        WHERE apr_repair_sessions.user_id = ${user.userId}
      `;

      res.status(200).json({ ok: true });
      return;
    }

    if (req.method === 'DELETE') {
      const idParam = typeof req.query.id === 'string' ? req.query.id : '';
      const allParam = req.query.all === 'true';

      if (allParam) {
        await sql`DELETE FROM apr_repair_sessions WHERE user_id = ${user.userId}`;
        res.status(200).json({ ok: true });
        return;
      }

      if (!idParam) {
        res.status(400).json({ error: 'Provide ?id=<sessionId> or ?all=true.' });
        return;
      }

      await sql`
        DELETE FROM apr_repair_sessions
        WHERE id = ${idParam} AND user_id = ${user.userId}
      `;
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed.' });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Database session error.',
    });
  }
}
