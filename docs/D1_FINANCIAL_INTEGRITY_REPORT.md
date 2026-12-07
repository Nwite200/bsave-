# D1 Financial Integrity Assessment — Phase 2

**Status:** Phase 2 integrity gate passed on a remote dev D1; **D1 is not yet approved for production financial data**.
**Branch/worktree:** `d1-financial-integrity-prototype` (separate worktree; main worktree untouched)
**D1 database:** `budget-s-d1-integrity-active` (isolated dev database in the active Cloudflare account, ID `80c278ba-8adb-437a-9808-bea179cc5b6e`)
**Probe Worker:** `budget-s-d1-integrity` (dev-only, token-protected, not a financial API)
**Data:** synthetic fixtures only. No customer or production financial records were copied.
**Application modules ported:** none.

---

## 1. Purpose

This prototype tests whether Cloudflare D1 can safely support Budget S's financial write path before any lending or ledger module is migrated. It uses integer kobo, explicit SQL constraints, guarded D1 batches and a test-only TypeScript service.

## 2. What was implemented

- `workers/d1-integrity` TypeScript prototype with migrations, rollback and tests.
- Versioned D1 migrations for:
  - loans, schedules, payment records, allocations and repayment expectations
  - reversal expectations
  - immutable loan transactions
  - ledger accounts, transactions and entries
  - CHECK-constrained guard tables used to abort unsupported guarded states
- Integer-only money arithmetic. No JavaScript floating-point money.
- D1 batch-based repayment posting with:
  - optimistic loan version guard
  - per-operation idempotency key guard (`last_operation_key`)
  - final payment-posting trigger that verifies allocations and schedule expectations
  - final ledger-posting trigger that verifies debit/credit equality
- **Full payment reversal** that:
  - aggregates allocations per schedule before computing expected paid amounts
  - restores schedule paid amounts and status
  - restores loan `total_paid_kobo`, `outstanding_kobo` and `completed` → `active`
  - writes a compensating, balanced ledger transaction
  - verifies every schedule reached its expected reversed amount before finalising
  - rejects duplicate reversals
  - never mutates original posted ledger entries
- Unique payment, receipt, transaction and idempotency constraints.
- Idempotency race handling that returns the existing payment after a duplicate unique conflict.
- Integer-kobo early-settlement rebate calculation.
- Local migration, manual rollback script, SQL export/restore and consistency checks.
- A token-protected probe Worker surface (`/probe/*`) used only for remote evidence.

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
| 10 | Full ledger + loan + schedule reversal | **Pass (local)** | Compensating entries balanced; loan paid 0/outstanding 12,000/active; schedule 0/pending; duplicate reversal rejected; original entries unchanged |
| 11 | Foreign keys | **Pass (local)** | Orphan schedule insert rejected |
| 12 | Check constraints | **Pass (local)** | Zero principal and negative schedule total rejected |
| 13 | Migration rollback | **Pass (local, manual)** | `rollback/0001_down.sql` removed schema; migrations re-applied |
| 14 | Backup and restore | **Pass (local)** | Export 8.2 KB; drop schema; restore; counts restored and ledger imbalance 0 |
| 15 | Consistency check | **Pass (local)** | Loans 1, schedules 1, posted ledger 1, debit-credit imbalance 0 after restore |
| 16 | Local performance | **Pass (local only)** | 30 concurrent repayments in **76 ms** in local workerd |
| 17 | Remote D1 migrations | **Pass** | `0001`, `0002`, `0003_reversal_parity.sql` applied to `budget-s-d1-integrity-active` |
| 18 | Remote same-key concurrency | **Pass** | 8 parallel repayments, one key: **1 payment**, 6 idempotent replays, 1 edge error; imbalance 0 |
| 19 | Remote different-key concurrency | **Pass** | 8 parallel repayments, different keys, same expected version: **1 payment**, 7 conflicts; imbalance 0 |
| 20 | Remote reversal parity | **Pass** | Repay 4,000 → reverse: loan 0/12,000/active, schedule 0/pending, 2 posted ledger transactions, imbalance 0, duplicate reversal 409 |
| 21 | Remote export and restore | **Pass** | 24,358-byte remote export; imported into scratch SQLite; 12 payments, 12 ledger tx, 25 entries, imbalance 0 |
| 22 | Remote Time Travel | **Pass** | Restored to bookmark `00000001-0000002c-...`; post-restore counts unchanged |
| 23 | Remote latency | **Measured** | 12 sequential guarded repayments: p50 **1,038 ms**, p95 **1,086 ms**; bare `/health` baseline **~0.9 s** |
| 24 | Laravel module-level parity | **Not done** | Prototype covers the write path, not the full Laravel lending/KYC/notification surface |
| 25 | Conflict error mapping | **Pass** | 5 parallel conflicts returned `The loan changed before the payment could be posted.`; no SQL internals |
| 26 | Bound idempotency parameters | **Pass** | Repayment and ledger subqueries bind the key; 10/10 local tests and remote retest pass |
| 27 | Production load | **Not tested** | No production-scale or multi-region load test |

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

The insert violates the CHECK and aborts the batch. Separate guard tables (`guard_reverse`, `guard_ledger`, `guard_schedule`) make the failing invariant identifiable from the constraint name alone.

### 4.2 Zero-row updates do not abort a D1 batch

The first concurrent repayment test **posted both payments**. Both batches' loan `UPDATE ... WHERE version = ?` could not both match, but the zero-row update did not abort the batch.

**Fix:** the loan update writes a unique `last_operation_key`; the payment trigger requires:

```sql
version = NEW.expected_loan_version + 1
AND last_operation_key = NEW.idempotency_key
```

This is now also proven remotely: with 8 parallel different-key repayments, exactly one posted.

### 4.3 No interactive transactions or row locks

D1 provides batched statements, not PostgreSQL-style interactive transactions or `SELECT ... FOR UPDATE`. All related writes must be in one batch, and every conditional outcome must be guarded. A service cannot read, wait, then write inside a held transaction.

### 4.4 Reversal needed per-schedule allocation aggregation

The first reversal implementation treated each component allocation as a separate schedule reversal. A single 4,000 kobo payment allocated across interest, insurance, annual charge and principal produced four conflicting "expected paid" values (2,000 / 3,000 / 3,500 / 3,500) for the same schedule, and the guard correctly aborted.

**Fix:** aggregate allocations by schedule, then derive one expected paid amount per schedule. This is exactly the class of defect the reversal-parity test exists to catch, and it was found only because the guard was enforced.

### 4.5 Guard failures originally exposed internal constraint names (fixed)

Before hardening, a rejected concurrent payment returned:

```
D1_ERROR: CHECK constraint failed: value = 0
```

The service now maps guard and constraint failures to a stable domain message,
`The loan changed before the payment could be posted.`, and a regression test
asserts that no `SQLITE`, `CHECK` or `constraint` text reaches callers. A
production API should also log the internal detail with a request id.

### 4.6 Remote latency is dominated by client round-trip, not D1

From this environment:

- bare `/health` (no D1): 0.86–0.94 s
- `/probe/state` (5 D1 reads): 0.98–1.14 s
- guarded repayment (read loan, read schedules, batch, re-read): p50 1.04 s

So D1 adds roughly **0.1–0.2 s** per multi-statement repayment on top of a ~0.9 s client edge round-trip. That is usable, but it also shows the read-then-batch pattern costs several D1 round-trips. A production design should either build one guarded batch with optimistic retry, or serialise per loan through a Durable Object, before committing to interactive-style handlers.

D1 reported `served_by_region: WEUR`, `served_by_colo: LHR`, `served_by_primary: true` during the checks.

### 4.7 One parallel request failed at the edge

In the 8-request same-key test, one request returned an edge `404` with `error code: 1042` instead of reaching the Worker. The database outcome was still correct: one payment. This is recorded as an observed edge/network failure, not a data-integrity failure, and it reinforces the need for client retry with the same idempotency key.

### 4.8 Idempotency key interpolation removed

The repayment builder originally embedded the idempotency key into a correlated
subquery after escaping single quotes. It was not exploitable as written, but it
was still string concatenation in SQL. The key is now a bound parameter in every
statement, including the payment-posting and ledger subqueries. No request value
is interpolated into SQL.

## 5. Remote evidence detail

### 5.1 Same-key concurrency

8 parallel `POST /probe/repay` with the same key, `expectedLoanVersion: 0`, 4,000 kobo:

- 7 × HTTP 200: 1 created, 6 `wasExisting: true`
- 1 × edge `404` (`1042`)
- Result: 1 payment, 1 ledger transaction, paid 4,000, outstanding 8,000, version 1, imbalance 0
- Elapsed 1.148 s

### 5.2 Different-key concurrency

8 parallel `POST /probe/repay` with distinct keys, `expectedLoanVersion: 0`, 1,000 kobo:

- 1 × HTTP 200 created
- 7 × HTTP 409 conflict (4 "loan version changed before the batch was built", 3 guard CHECK)
- Result: 1 payment, paid 1,000, outstanding 11,000, version 1, imbalance 0
- Elapsed 1.086 s

### 5.3 Reversal

Repay 4,000, then reverse:

- payment status `reversed`
- loan paid 0, outstanding 12,000, status `active`, version 2
- schedule paid 0, status `pending`
- 2 posted ledger transactions (repayment + reversal), imbalance 0
- second reversal → HTTP 409 "Payment was already reversed."

### 5.4 Export, restore and Time Travel

- `wrangler d1 export ... --remote` produced a 24,358-byte SQL file with 103 INSERT statements.
- Importing it into a scratch SQLite database reproduced: 1 loan, 1 schedule, 12 payments, 12 ledger transactions, 25 entries, imbalance 0, loan `completed` with 12,000 paid.
- `wrangler d1 time-travel info` returned bookmark `00000001-0000002c-0000513a-a8a4bd1a6dda185b0b0f00da460eec9a`.
- `wrangler d1 time-travel restore` completed; post-restore query returned the same 12 payments, 12 ledger transactions, paid 12,000 and imbalance 0.

### 5.5 Probe surface

The dev probe Worker exposes, behind `Authorization: Bearer <PROBE_TOKEN>`:

- `POST /probe/reset` — recreate the synthetic loan/schedule fixture
- `POST /probe/repay` — call the real `repay()` service
- `POST /probe/reverse` — call the real `reversePayment()` service
- `GET /probe/state` — loan, schedules, payments, ledger totals, imbalance

`/health` returns `financialApi: false` and `d1Approved: false`. The token is a Worker secret and is not in Git.

## 6. Decision

**Phase 2 technical gate: passed on a remote dev D1.**
**D1 production approval: still withheld.**

Approved basis:

1. Remote schema migrations apply cleanly.
2. Remote same-key and different-key concurrency preserve one-payment and balance invariants.
3. Remote reversal restores loan, schedule and ledger state and rejects duplicates.
4. Remote export, restore and Time Travel work.
5. Remote guarded repayment latency is usable at prototype scale.

Still required before any financial module port:

1. Security review of guard tables and triggers. (Parameterisation and error
   mapping are now addressed in the prototype.)
2. Module-level parity with Laravel: loan creation, schedule generation, partial/full/early settlement, overpayment rejection, reversals, receipts, notifications and RBAC.
3. Staging rehearsal on a disposable database with a real migration rollback.
4. A written decision between:
   - D1 + explicit operation-token guards and batched writes, or
   - D1 + a Durable Object per loan/ledger coordinator, or
   - managed PostgreSQL if Cloudflare-native options cannot meet the invariants.
5. Production-scale load, multi-region behaviour and Time Travel retention policy sign-off.
6. Explicit approval before migrating any customer or financial data.

Laravel/PostgreSQL remains the reference implementation. No lending, repayment, KYC, ledger or customer module has been ported.

## 7. Reproduce

Local suite:

```bash
cd workers/d1-integrity
npm install --legacy-peer-deps
npm test
```

Local migration/export/restore:

```bash
npx wrangler d1 migrations apply budget-s-d1-integrity-active --local
npx wrangler d1 execute budget-s-d1-integrity-active --local --file=/tmp/d1-fixture.sql
npx wrangler d1 export budget-s-d1-integrity-active --local --output=/tmp/d1-backup.sql
npx wrangler d1 execute budget-s-d1-integrity-active --local --file=rollback/0001_down.sql
npx wrangler d1 execute budget-s-d1-integrity-active --local --file=/tmp/d1-backup.sql
```

Remote (requires the active Cloudflare account):

```bash
export CLOUDFLARE_ACCOUNT_ID=<active-account-id>
npx wrangler d1 migrations apply budget-s-d1-integrity-active --remote
npx wrangler deploy
npx wrangler d1 export budget-s-d1-integrity-active --remote --output=/tmp/d1-remote-backup.sql
npx wrangler d1 time-travel info budget-s-d1-integrity-active
```

## 8. Evidence boundaries

- No physical Android device used.
- No production data, DNS, Worker route, customer account or payment record touched.
- The remote D1 is a dev prototype database containing synthetic fixtures for loan `9100`.
- Local and remote prototype results are not a substitute for module-level Laravel parity or a production load test.
- D1 production approval remains **blocked** pending sections 6.1–6.7.
