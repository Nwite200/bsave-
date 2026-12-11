CREATE TABLE IF NOT EXISTS ledger_openings (
  account_id TEXT PRIMARY KEY,
  reference TEXT,
  amount_kobo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
