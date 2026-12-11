ALTER TABLE payout_requests ADD COLUMN ledger_entry_id TEXT;
ALTER TABLE payout_requests ADD COLUMN is_mock INTEGER NOT NULL DEFAULT 0;
ALTER TABLE alatpay_collections ADD COLUMN ledger_entry_id TEXT;
ALTER TABLE alatpay_collections ADD COLUMN is_mock INTEGER NOT NULL DEFAULT 0;
