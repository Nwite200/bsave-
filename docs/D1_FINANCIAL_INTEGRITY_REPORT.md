# D1 Financial Integrity Assessment — Phase 2

**Status:** Local prototype passed; **D1 is not approved for production**.
**Branch/worktree:** `d1-financial-integrity-prototype` (separate worktree; main worktree untouched)
**D1 database:** `budget-s-d1-integrity-active` (isolated dev database in the active Cloudflare account, ID `80c278ba-8adb-437a-9808-bea179cc5b6e`)
**Data:** synthetic fixtures only. No customer or production financial records were copied.
**Application modules ported:** none.

---

## 1. Purpose

This prototype tests whether Cloudflare D1 can safely support Budget S's financial write path before any lending or ledger module is migrated. It uses integer kobo, explicit SQL constraints, guarded D1 batches and a test-only TypeScript service.

## 2. What was implemented

- `workers/d1-integrity` TypeScript prototype.
- Versioned D1 migrations for:
  - loans, schedules, payment records, allocations and repayment expectations
  - immutable loan transactions
  - ledger accounts, transactions and entries
  - a CHECK-constrained `guard_fail` table used to abort unsupported guarded states
- Integer-only money/r arithmetic. No JavaScript floating-point money.
- D1 batch-based repayment posting with:
  - optimistic loan version guard
  - per-operation idempotency key guard (`last_operation_key`)
  - final payment-posting trigger that verifies allocations and schedule expectations
  - final ledger-posting trigger that verifies debit/credit equality
- Unique payment, receipt, transaction and idempotency constraints.
- Idempotency race handling that returns the existing payment after a duplicate unique conflict.
- Ledger reversal with compensating entries; original posted entries are not mutated.
- Integer-kobo early-settlement rebate calculation.
- Local migration, manual rollback script, SQL export/restore and consistency checks.

All tests run against D1's SQLite/workerd semantics through `@cloudflare/vitest-pool-workers` and D1.

## 3. Results

| # | Test | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Atomic multi-statement batch rollback | **Pass (local)** | Invalid second statement rolled back the first insert; loan count 0 |
| 2 | Double-entry ledger posting | **Pass (local)** | Posted transaction debits = credits = amount |
| 3 | Concurrent duplicate idempotency key | **Pass (local)** | Two concurrent calls produced one payment/ledger posting and one idempotent replay |
| 4 | Concurrent different repayments | **Pass (local, after fix)** | One succeeds, one `RepaymentConflict`; one payment and one balance change |
| 5 | Idempotency keys | **Pass (local)** | Unique key + guarded operation token |
| 6 | Unique transaction/reference constraints | **Pass (local)** | Duplicate references rejected |
| 7 | Partial repayment | **Pass (local)** | Schedule 4,000/12,000 paid; loan outstanding reduced once |
| 8 | Full repayment | **Pass (local)** | Loan completed; schedule paid; outstanding 0 |
| 9 | Early settlement rebate | **Pass (local)** | 50% rebate produced 12,175,000 kobo for the fixture |
| 10 | Ledger reversal | **Pass (local, ledger scope)** | Balanced compensating entries; original entries unchanged; duplicate reversal rejected |
| 11 | Foreign keys | **Pass (local)** | Orphan schedule insert rejected |
| 12 | Check constraints | **Pass (local)** | Zero principal and negative schedule total rejected |
| 13 | Migration rollback | **Pass (local, manual)** | `rollback/0001_down.sql` removed schema; migrations re-applied |
| 14 | Backup and restore | **Pass (local)** | Export 8.2 KB; drop schema; restore; counts restored and ledger imbalance 0 |
| 15 | Consistency check | **Pass (local)** | Loans 1, schedules 1, posted ledger 1, debit-credit imbalance 0 after restore |
| 16 | Performance | **Pass (local only)** | 30 concurrent repayments in **76 ms** in local workerd |
| 17 | Remote D1 migration | **Schema applied** | `budget-s-d1-integrity-active` remote migrations applied successfully |
| 18 | Remote trigger/guard smoke | **Pass** | Remote stale-version payment rejected by `CHECK constraint failed: value = 0`; fixture + guarded payment succeeded; cleanup completed |
| 19 | Remote concurrency/load/backup/Time Travel | **Not verified** | No remote Worker load harness or authorized remote export/Time Travel run yet |
| 20 | Full lending reversal parity | **Not implemented/proven** | Prototype reverses payment + ledger, not the full loan/schedule recomputation |
| 21 | Remote load and latency | **Not tested** | Local-only performance; no remote load evidence |

**Automated local suite: 10/10 tests passing** (`npm test` in `workers/d1-integrity`).

## 4. Critical findings

### 4.1 D1 rejects `RAISE()` in triggers

The first migration failed with `SQLITE_ERROR: near "RAISE"`. D1 does support triggers, but the abort mechanism must be a deliberate constraint failure.

**Working pattern:**

```sql
CREATE TABLE guard_fail (value INTEGER NOT NULL CHECK (value = 0));

CREATE TRIGGER payment_guard
BEFORE INSERT ON payment_records
WHEN <invalid condition>
BEGIN
  INSERT INTO guard_fail (value) VALUES (1);
END;
```

The insert violates the CHECK and aborts the batch. This is now used for:
- stale loan version
- final payment allocation/schedule validation
- unbalanced ledger finalisation
- invalid schedule paid amount

### 4.2 Zero-row updates do not abort a D1 batch

The first concurrent repayment test **posted both payments**. Both batches' loan `UPDATE ... WHERE version = ?` could not both match, but the zero-row update did not abort the batch. The second payment insert still saw the first batch's new version and passed a simple `version = expected + 1` check.

**Fix used in the prototype:** the loan update writes a unique `last_operation_key`; the payment trigger requires both:

```sql
version = NEW.expected_loan_version + 1
AND last_operation_key = NEW.idempotency_key
```

The stale batch's update cannot write its key, so its payment insert is aborted and the entire batch rolls back.

This confirms the master-plan warning. A production D1 design must use an operation token/optimistic concurrency guard plus explicit validation, or a Durable Object serialisation layer.

### 4.3 No interactive transactions or row locks

D1 provides batched statements, not PostgreSQL-style interactive transactions or `SELECT ... FOR UPDATE`. All related writes must be in one batch, and every conditional outcome must be guarded. A service cannot read, wait, then write inside a held transaction.

### 4.4 Remote D1 is now aligned to the active account

The initial remote D1 was created under a different Cloudflare account, which caused authorization `code 7403` on follow-up operations. A new dev database, `budget-s-d1-integrity-active` (`80c278ba-8adb-437a-9808-bea179cc5b6e`), was created under the active Worker account. Remote migrations applied, a synthetic fixture was inserted, the stale-version guard rejected an invalid payment via the CHECK guard, a valid guarded payment was accepted, and the fixture was cleaned up.

Remote concurrency, remote load, remote export/restore and Time Travel remain unverified. The remote schema now exists and no synthetic fixture is retained.

### 4.5 Reversal is only partially proven

The prototype proves:
- original ledger entries remain unchanged
- a balanced compensating ledger transaction is posted
- duplicate reversal is rejected

It does **not** yet prove full Laravel-equivalent loan/schedule recomputation after reversal. That remains a Phase 2B requirement.

## 5. Decision

**D1 is not approved for production financial data.**

It is a promising candidate, but the gate requires:

1. Remote D1 execution with authorized Wrangler credentials.
2. Remote concurrent repayment tests (same and different keys).
3. Remote backup/restore and D1 Time Travel verification.
4. Remote latency/load testing at realistic concurrency.
5. Full reversal parity including schedules, loan balances, deposits and ledger.
6. A decision between:
   - D1 + explicit operation-token guards and batched writes, or
   - D1 + a Durable Object per loan/ledger coordinator, or
   - a managed PostgreSQL fallback if the Cloudflare-native options cannot meet the invariants.
7. Migration rollback/restore rehearsal in staging, not production.
8. Security review of the guard tables/triggers and all SQL.

No lending, repayment, KYC, ledger or customer module has been ported. Laravel/PostgreSQL remains the reference implementation.

## 6. Reproduce locally

```bash
cd workers/d1-integrity
npm install --legacy-peer-deps
npm test
```

Local migration/export/restore evidence was produced with:

```bash
npx wrangler d1 migrations apply budget-s-d1-integrity-active --local
npx wrangler d1 execute budget-s-d1-integrity-active --local --file=/tmp/d1-fixture.sql
npx wrangler d1 export budget-s-d1-integrity-active --local --output=/tmp/d1-backup.sql
npx wrangler d1 execute budget-s-d1-integrity-active --local --file=rollback/0001_down.sql
npx wrangler d1 execute budget-s-d1-integrity-active --local --file=/tmp/d1-backup.sql
```

## 7. Evidence boundaries

- No physical Android device used.
- No production data, DNS, Worker route, customer account or payment record touched.
- The remote D1 is a dev prototype database.
- The local 10/10 result is not a substitute for remote D1 concurrency, durability or Time Travel evidence.
- D1 approval remains **blocked** pending Phase 2B.
