-- Neon / PostgreSQL schema for per-user accounts and repair session history.
-- Note: The backend also auto-creates these tables safely via CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS apr_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS apr_repair_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES apr_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_apr_repair_sessions_user_created
  ON apr_repair_sessions (user_id, created_at DESC);
