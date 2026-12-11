ALTER TABLE savings_contributions ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_savings_contributions_idempotency ON savings_contributions(idempotency_key);
