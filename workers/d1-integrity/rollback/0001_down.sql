-- Manual forward-only D1 rollback. D1 migrations do not provide automatic down
-- migrations; this script is applied to a restored/scratch database only.
DROP TRIGGER IF EXISTS trg_schedule_update_guard;
DROP TRIGGER IF EXISTS trg_ledger_post_guard;
DROP TRIGGER IF EXISTS trg_payment_reverse_guard;
DROP TRIGGER IF EXISTS trg_payment_post_guard;
DROP TRIGGER IF EXISTS trg_payment_insert_guard;
DROP TABLE IF EXISTS ledger_entries;
DROP TABLE IF EXISTS ledger_transactions;
DROP TABLE IF EXISTS ledger_accounts;
DROP TABLE IF EXISTS loan_transactions;
DROP TABLE IF EXISTS reversal_expectations;
DROP TABLE IF EXISTS repayment_expectations;
DROP TABLE IF EXISTS repayment_allocations;
DROP TABLE IF EXISTS payment_records;
DROP TABLE IF EXISTS loan_schedules;
DROP TABLE IF EXISTS loans;
DROP TABLE IF EXISTS guard_fail;
DROP TABLE IF EXISTS guard_reverse;
DROP TABLE IF EXISTS guard_ledger;
DROP TABLE IF EXISTS guard_schedule;
DROP TABLE IF EXISTS d1_migrations;
