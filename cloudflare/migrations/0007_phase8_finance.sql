ALTER TABLE payment_records ADD COLUMN ledger_entry_id TEXT;
ALTER TABLE payment_records ADD COLUMN reversed_at DATETIME;
ALTER TABLE payment_records ADD COLUMN reversal_transaction_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_payment_records_loan_status ON payment_records(loan_id, status);
CREATE INDEX IF NOT EXISTS idx_loan_schedules_due_status ON loan_schedules(due_date, status);
