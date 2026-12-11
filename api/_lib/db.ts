import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let schemaInitializedForUrl: string | null = null;

export function getDatabaseUrl(): string | null {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim() ||
    '';
  return url || null;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

export async function getDb(): Promise<NeonQueryFunction<false, false>> {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error(
      'Database is not configured. Connect Neon Postgres (DATABASE_URL) in Vercel Storage / Environment Variables.'
    );
  }
  const sql = neon(url);

  if (schemaInitializedForUrl !== url) {
    await sql`
      CREATE TABLE IF NOT EXISTS apr_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS apr_repair_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES apr_users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        payload JSONB NOT NULL
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_apr_repair_sessions_user_created
      ON apr_repair_sessions (user_id, created_at DESC)
    `;
    schemaInitializedForUrl = url;
  }

  return sql;
}
