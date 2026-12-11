-- Cloudflare-only staging: explicit demo classification.
-- The current SQLite dataset is demo/test data. Real records can be imported
-- later with is_demo = 0 after verification.

ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE customers ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE loans ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payment_records ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE bank_journal_entries ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sandbox_transactions ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payout_requests ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE vip_investments ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;
ALTER TABLE alatpay_collections ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS data_classification (
  table_name TEXT PRIMARY KEY,
  classification TEXT NOT NULL,
  notes TEXT
);

INSERT OR REPLACE INTO data_classification (table_name, classification, notes) VALUES
  ('users', 'demo', 'Seed staff and demo customer accounts; no verified real identities.'),
  ('customers', 'demo', 'Demo customer profiles only.'),
  ('customer_kyc_records', 'demo', 'Demo KYC metadata; no live BVN/NIN lookup.'),
  ('customer_documents', 'demo', 'Demo KYC document metadata; files must be moved to R2 separately.'),
  ('loans', 'demo', 'All current loans have is_test = 1 and environment = simulation.'),
  ('payment_records', 'demo', 'Demo repayment records.'),
  ('bank_journal_entries', 'demo', 'Sandbox ledger entries.'),
  ('sandbox_transactions', 'demo', 'Sandbox wallet transactions.'),
  ('payout_requests', 'demo', 'Wema payout simulator records.'),
  ('vip_investments', 'demo', 'Sandbox VIP Investment.'),
  ('alatpay_collections', 'demo', 'No live collections imported.'),
  ('audit_logs', 'demo', 'Demo audit events; not imported into the staging D1 until PII review.');
