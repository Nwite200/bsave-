-- Phase 2B: full payment-reversal parity.
-- Adds the reversal expectation guard and splits guard tables so a failed
-- invariant is identifiable from the CHECK constraint name alone.

CREATE TABLE IF NOT EXISTS reversal_expectations (
  id INTEGER PRIMARY KEY,
  payment_record_id INTEGER NOT NULL REFERENCES payment_records(id) ON DELETE CASCADE,
  loan_schedule_id INTEGER NOT NULL REFERENCES loan_schedules(id) ON DELETE RESTRICT,
  expected_amount_paid_kobo INTEGER NOT NULL CHECK (expected_amount_paid_kobo >= 0)
);

CREATE TABLE IF NOT EXISTS guard_reverse (reverse_guard INTEGER NOT NULL CHECK (reverse_guard = 0));
CREATE TABLE IF NOT EXISTS guard_ledger (ledger_guard INTEGER NOT NULL CHECK (ledger_guard = 0));
CREATE TABLE IF NOT EXISTS guard_schedule (schedule_guard INTEGER NOT NULL CHECK (schedule_guard = 0));

DROP TRIGGER IF EXISTS trg_payment_reverse_guard;
CREATE TRIGGER trg_payment_reverse_guard
BEFORE UPDATE OF status ON payment_records
WHEN NEW.status = 'reversed' AND OLD.status = 'posted' AND (
  (SELECT COUNT(*) FROM reversal_expectations WHERE payment_record_id = NEW.id) = 0
  OR EXISTS (
    SELECT 1
    FROM reversal_expectations e
    JOIN loan_schedules s ON s.id = e.loan_schedule_id
    WHERE e.payment_record_id = NEW.id
      AND s.amount_paid_kobo != e.expected_amount_paid_kobo
  )
)
BEGIN
  INSERT INTO guard_reverse (reverse_guard) VALUES (1);
END;

DROP TRIGGER IF EXISTS trg_ledger_post_guard;
CREATE TRIGGER trg_ledger_post_guard
BEFORE UPDATE OF status ON ledger_transactions
WHEN NEW.status = 'posted' AND OLD.status = 'pending' AND (
  (SELECT COALESCE(SUM(debit_kobo), 0) FROM ledger_entries WHERE ledger_transaction_id = NEW.id)
    != (SELECT COALESCE(SUM(credit_kobo), 0) FROM ledger_entries WHERE ledger_transaction_id = NEW.id)
  OR (SELECT COALESCE(SUM(debit_kobo), 0) FROM ledger_entries WHERE ledger_transaction_id = NEW.id) != NEW.amount_kobo
)
BEGIN
  INSERT INTO guard_ledger (ledger_guard) VALUES (1);
END;

DROP TRIGGER IF EXISTS trg_schedule_update_guard;
CREATE TRIGGER trg_schedule_update_guard
BEFORE UPDATE OF amount_paid_kobo ON loan_schedules
WHEN NEW.amount_paid_kobo > NEW.total_due_kobo
BEGIN
  INSERT INTO guard_schedule (schedule_guard) VALUES (1);
END;

CREATE INDEX IF NOT EXISTS idx_reversal_expectations_payment
  ON reversal_expectations(payment_record_id);
