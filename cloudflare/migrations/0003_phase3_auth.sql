CREATE TABLE IF NOT EXISTS worker_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_hash TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_worker_sessions_user ON worker_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_worker_sessions_expiry ON worker_sessions(expires_at);

CREATE TABLE IF NOT EXISTS worker_audit_logs (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  action TEXT NOT NULL,
  description TEXT,
  ip TEXT,
  user_agent TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_worker_audit_user ON worker_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_worker_audit_created ON worker_audit_logs(created_at);

CREATE TABLE IF NOT EXISTS worker_rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);
