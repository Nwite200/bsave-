PRAGMA foreign_keys = ON;

CREATE TABLE loans (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  principal_kobo INTEGER NOT NULL CHECK (principal_kobo > 0),
  total_repayment_kobo INTEGER NOT NULL CHECK (total_repayment_kobo > 0),
  total_paid_kobo INTEGER NOT NULL DEFAULT 0 CHECK (total_paid_kobo >= 0),
  outstanding_kobo INTEGER NOT NULL CHECK (outstanding_kobo >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'reversed')),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  last_operation_key TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE loan_schedules (
  id INTEGER PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
  installment_no INTEGER NOT NULL,
  principal_due_kobo INTEGER NOT NULL CHECK (principal_due_kobo >= 0),
  interest_due_kobo INTEGER NOT NULL CHECK (interest_due_kobo >= 0),
  insurance_due_kobo INTEGER NOT NULL CHECK (insurance_due_kobo >= 0),
  annual_charge_due_kobo INTEGER NOT NULL CHECK (annual_charge_due_kobo >= 0),
  total_due_kobo INTEGER NOT NULL CHECK (total_due_kobo >= 0),
  amount_paid_kobo INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid_kobo >= 0 AND amount_paid_kobo <= total_due_kobo),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'overdue')),
  UNIQUE (loan_id, installment_no)
);

CREATE TABLE payment_records (
  id INTEGER PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  expected_loan_version INTEGER NOT NULL CHECK (expected_loan_version >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'posted', 'reversed')),
  created_at TEXT NOT NULL
);

CREATE TABLE repayment_allocations (
  id INTEGER PRIMARY KEY,
  payment_record_id INTEGER NOT NULL REFERENCES payment_records(id) ON DELETE RESTRICT,
  loan_schedule_id INTEGER NOT NULL REFERENCES loan_schedules(id) ON DELETE RESTRICT,
  component TEXT NOT NULL CHECK (component IN ('principal', 'interest', 'insurance', 'annual_charge')),
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0)
);

CREATE TABLE repayment_expectations (
  id INTEGER PRIMARY KEY,
  payment_record_id INTEGER NOT NULL REFERENCES payment_records(id) ON DELETE CASCADE,
  loan_schedule_id INTEGER NOT NULL REFERENCES loan_schedules(id) ON DELETE RESTRICT,
  expected_amount_paid_kobo INTEGER NOT NULL CHECK (expected_amount_paid_kobo >= 0)
);

CREATE TABLE reversal_expectations (
  id INTEGER PRIMARY KEY,
  payment_record_id INTEGER NOT NULL REFERENCES payment_records(id) ON DELETE CASCADE,
  loan_schedule_id INTEGER NOT NULL REFERENCES loan_schedules(id) ON DELETE RESTRICT,
  expected_amount_paid_kobo INTEGER NOT NULL CHECK (expected_amount_paid_kobo >= 0)
);

CREATE TABLE loan_transactions (
  id INTEGER PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('repayment', 'payment_reversal')),
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  created_at TEXT NOT NULL
);

CREATE TABLE guard_fail (
  value INTEGER NOT NULL CHECK (value = 0)
);
CREATE TABLE guard_reverse (reverse_guard INTEGER NOT NULL CHECK (reverse_guard = 0));
CREATE TABLE guard_ledger (ledger_guard INTEGER NOT NULL CHECK (ledger_guard = 0));
CREATE TABLE guard_schedule (schedule_guard INTEGER NOT NULL CHECK (schedule_guard = 0));

CREATE TABLE ledger_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset', 'liability', 'income', 'equity', 'expense'))
);

CREATE TABLE ledger_transactions (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('repayment', 'reversal')),
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'posted', 'reversed')),
  source_payment_id INTEGER REFERENCES payment_records(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL
);

CREATE TABLE ledger_entries (
  id INTEGER PRIMARY KEY,
  ledger_transaction_id INTEGER NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
  account_code TEXT NOT NULL REFERENCES ledger_accounts(code) ON DELETE RESTRICT,
  debit_kobo INTEGER NOT NULL DEFAULT 0 CHECK (debit_kobo >= 0),
  credit_kobo INTEGER NOT NULL DEFAULT 0 CHECK (credit_kobo >= 0),
  CHECK ((debit_kobo > 0 AND credit_kobo = 0) OR (credit_kobo > 0 AND debit_kobo = 0))
);

CREATE INDEX idx_schedules_loan ON loan_schedules(loan_id, installment_no);
CREATE INDEX idx_payments_loan ON payment_records(loan_id, status);
CREATE INDEX idx_ledger_source ON ledger_transactions(source_payment_id);
CREATE INDEX idx_ledger_entries_transaction ON ledger_entries(ledger_transaction_id);

-- A payment may only begin after the loan version has been advanced by the
-- guarded batch update. This makes stale concurrent writers abort the batch.
CREATE TRIGGER trg_payment_insert_guard
BEFORE INSERT ON payment_records
WHEN (SELECT COUNT(*) FROM loans WHERE id = NEW.loan_id) != 1
  OR (SELECT version FROM loans WHERE id = NEW.loan_id) != NEW.expected_loan_version + 1
  OR (SELECT last_operation_key FROM loans WHERE id = NEW.loan_id) != NEW.idempotency_key
BEGIN
  INSERT INTO guard_fail (value) VALUES (1);
END;

-- Finalise a payment only when allocations sum to the payment and every
-- expected schedule update actually landed. Zero-row updates cannot be assumed
-- to abort a D1 batch by themselves.
CREATE TRIGGER trg_payment_post_guard
BEFORE UPDATE OF status ON payment_records
WHEN NEW.status = 'posted' AND OLD.status = 'pending' AND (
  (SELECT COUNT(*) FROM repayment_allocations WHERE payment_record_id = NEW.id) = 0
  OR (SELECT COALESCE(SUM(amount_kobo), 0) FROM repayment_allocations WHERE payment_record_id = NEW.id) != NEW.amount_kobo
  OR (SELECT COUNT(*) FROM repayment_expectations WHERE payment_record_id = NEW.id) = 0
  OR EXISTS (
    SELECT 1
    FROM repayment_expectations e
    JOIN loan_schedules s ON s.id = e.loan_schedule_id
    WHERE e.payment_record_id = NEW.id
      AND s.amount_paid_kobo != e.expected_amount_paid_kobo
  )
)
BEGIN
  INSERT INTO guard_fail (value) VALUES (1);
END;

-- A reversal finalises last; verify every schedule actually returned to its
-- expected paid amount before the payment can be marked reversed.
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

-- A posted ledger transaction must balance exactly; finalisation occurs after
-- its entries are inserted in the same D1 batch.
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

CREATE TRIGGER trg_schedule_update_guard
BEFORE UPDATE OF amount_paid_kobo ON loan_schedules
WHEN NEW.amount_paid_kobo > NEW.total_due_kobo
BEGIN
  INSERT INTO guard_schedule (schedule_guard) VALUES (1);
END;
