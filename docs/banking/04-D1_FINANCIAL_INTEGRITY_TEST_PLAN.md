# Budget S — D1 Financial Integrity Test Plan (Banking Scope)

**Version:** 1.0 draft for review
**Status:** Plan. Phase 2 lending-write prototype passed technically on a dev D1; banking scope is **not tested** and D1 is **not approved** for production financial data.
**Related evidence:** `../D1_FINANCIAL_INTEGRITY_REPORT.md`, `../ADR-001-D1-COORDINATION.md`

---

## 1. Objective

Prove that Cloudflare D1, with the approved coordination model, can safely store and mutate Budget S banking records:

- customer account metadata and verified balance snapshots,
- deposits, withdrawals and transfers with partner references,
- savings records,
- PFM entries,
- loan records after parity,
- ledger, audit, idempotency and reconciliation records.

The partner's core banking ledger remains authoritative for funds. This plan tests Budget S's internal records, statuses and accounting, not the partner's solvency.

## 2. Non-negotiable invariants

| ID | Invariant |
| --- | --- |
| INV-01 | No floating-point money anywhere in the write path. |
| INV-02 | Every financial posting is balanced (debits = credits) or is not persisted. |
| INV-03 | Posted records are immutable; corrections are compensating entries. |
| INV-04 | One partner event or idempotency key produces at most one internal financial effect. |
| INV-05 | A conditional transition that matches zero rows aborts the whole batch. |
| INV-06 | Account/loan balances recompute exactly from postings under the documented formula. |
| INV-07 | A customer cannot read or mutate another customer's records. |
| INV-08 | Status never regresses or advances on a forged/replayed event. |
| INV-09 | `unknown` is preserved; a timeout is never stored as failure or success. |
| INV-10 | Every money movement has an actor, timestamp, idempotency key and partner reference or explicit absence. |
| INV-11 | Reconciliation difference is detectable and explainable per day. |
| INV-12 | Backup/restore reproduces balances and references exactly. |

## 3. Environment and data

- Isolated D1 database per environment.
- Synthetic customers and partner references only.
- No production records.
- Fixed clock injection for time-based tests where possible.
- Partner adapter mock that can return success, failure, timeout, duplicate, out-of-order and malformed events.
- Test data generator for amounts around rounding boundaries (1 kobo, 99,999.99, zero, max limit).

## 4. Test matrix

### 4.1 Schema and constraints

| ID | Test | Expected |
| --- | --- | --- |
| SCH-01 | Foreign keys reject orphan account, transaction, entry | Rejected |
| SCH-02 | Unique partner transaction id | Duplicate rejected |
| SCH-03 | Unique idempotency key | Duplicate rejected |
| SCH-04 | CHECK amount > 0, non-negative balances | Invalid rejected |
| SCH-05 | Account status enum | Invalid rejected |
| SCH-06 | Money columns are INTEGER kobo | No REAL/TEXT money |
| SCH-07 | Migration applies from empty database | Clean |
| SCH-08 | Manual rollback removes schema | Clean re-apply |

### 4.2 Atomicity and guards

| ID | Test | Expected |
| --- | --- | --- |
| ATM-01 | Second statement invalid rolls back first | No partial write |
| ATM-02 | Zero-row guarded update aborts dependent insert | No payment/transfer created |
| ATM-03 | Guard table CHECK abort is identifiable | Stable domain error |
| ATM-04 | Batch containing unbalanced ledger finalisation | Rolled back |
| ATM-05 | Batch with stale account version | Rolled back |
| ATM-06 | Retry after rollback with fresh version succeeds once | One effect |

### 4.3 Deposits

| ID | Test | Expected |
| --- | --- | --- |
| DEP-01 | Valid signed webhook credits once | One record, balance +amount |
| DEP-02 | Same event replayed | No second credit |
| DEP-03 | Two concurrent deliveries of same event | One record |
| DEP-04 | Out-of-order older event after newer | State does not regress |
| DEP-05 | Invalid signature | Rejected, no record |
| DEP-06 | Stale timestamp | Rejected |
| DEP-07 | Partner timeout then query says success | Verified success, no duplicate |
| DEP-08 | Partner query says failed | Failed state, no credit |
| DEP-09 | Deposit reversal | Compensating entry, balance restored |
| DEP-10 | Screenshot upload | Never credits |

### 4.4 Withdrawals and transfers

| ID | Test | Expected |
| --- | --- | --- |
| WDR-01 | Valid instruction debits/encumbers exactly once | One instruction, correct balance |
| WDR-02 | Duplicate idempotency key | Returns original, no second send |
| WDR-03 | Two concurrent requests with same key | One partner call, one effect |
| WDR-04 | Two concurrent requests with different keys and insufficient available balance | One succeeds, one rejected |
| WDR-05 | Partner timeout | Stored `unknown`, poll scheduled |
| WDR-06 | Partner success after unknown | Reconciled to success once |
| WDR-07 | Partner failure after unknown | Released/compensated once |
| WDR-08 | Limit exceeded | Rejected before partner call |
| WDR-09 | Step-up token missing/expired | Rejected |
| WDR-10 | Transfer fee and total | Exact integer arithmetic |
| WDR-11 | Reversal | Compensating entry, original unchanged |
| WDR-12 | Duplicate partner webhook after success | No state change |

### 4.5 Accounts and balances

| ID | Test | Expected |
| --- | --- | --- |
| ACC-01 | Partner account number stored only from verified response | No local invention |
| ACC-02 | Balance snapshot conflict | Higher partner sequence wins |
| ACC-03 | Ledger vs available distinction | Correct fields |
| ACC-04 | Concurrent account updates | Version guard prevents lost update |
| ACC-05 | Account restriction blocks money out | Rejected |
| ACC-06 | Customer isolation | Cross-customer access denied |

### 4.6 Savings

| ID | Test | Expected |
| --- | --- | --- |
| SAV-01 | Planning goal contribution does not move money | Status stays planned |
| SAV-02 | Partner savings funding | Partner reference required |
| SAV-03 | Maturity/interest posting | Integer kobo, balanced where applicable |
| SAV-04 | Early withdrawal penalty | Documented rounding, no float |
| SAV-05 | Goal progress uses confirmed contributions only | Planned excluded from "saved" |

### 4.7 PFM

| ID | Test | Expected |
| --- | --- | --- |
| PFM-01 | Manual income/expense | Integer kobo |
| PFM-02 | Duplicate imported transaction | De-duplicated |
| PFM-03 | Budget totals | Exact sum, no float |
| PFM-04 | Category deletion with entries | Policy enforced |
| PFM-05 | Report totals | Reconcile to source |

### 4.8 Loans (parity with Laravel)

| ID | Test | Expected |
| --- | --- | --- |
| LON-01 | Pricing snapshot immutable | Unchanged after creation |
| LON-02 | Partial/full/early repayment | Matches Laravel fixtures |
| LON-03 | Concurrent repayments | One posting per key |
| LON-04 | Reversal restores loan, schedule, ledger | Matches Laravel |
| LON-05 | Security deposit refund | Balanced |
| LON-06 | Trial balance | Balanced |

### 4.9 Reconciliation and audit

| ID | Test | Expected |
| --- | --- | --- |
| REC-01 | Matched transaction | Classified matched |
| REC-02 | Amount mismatch | Exception with difference |
| REC-03 | Missing internally | Exception created |
| REC-04 | Missing at partner | Exception created |
| REC-05 | Timing difference within window | Cleared later |
| REC-06 | Audit entry for every mutation | Present, append-only |
| REC-07 | Audit export | Complete for date range |

### 4.10 Failure injection

| ID | Test | Expected |
| --- | --- | --- |
| FAI-01 | Worker crash between partner call and store | No duplicate on retry |
| FAI-02 | D1 error mid-batch | Full rollback |
| FAI-03 | Queue retry after success | Idempotent no-op |
| FAI-04 | Webhook delivered twice across regions | One effect |
| FAI-05 | Clock skew | Signature and status logic safe |
| FAI-06 | Partner returns malformed payload | Rejected and stored for review |

### 4.11 Backup, restore and Time Travel

| ID | Test | Expected |
| --- | --- | --- |
| BAK-01 | Export remote database | Complete SQL |
| BAK-02 | Restore into scratch | Counts and balances match |
| BAK-03 | Time Travel to bookmark | Data matches bookmark |
| BAK-04 | Restore then replay events | No duplicates |
| BAK-05 | Retention window documented | Meets policy |

### 4.12 Performance

| ID | Test | Threshold |
| --- | --- | --- |
| PERF-01 | 30 concurrent same-key deposits | One effect, no errors |
| PERF-02 | 50 concurrent different-key transfers | Correct accept/reject count |
| PERF-03 | Worker-side p95 transfer initiation | < 150 ms D1 time |
| PERF-04 | Worker-side p95 balance read | < 50 ms D1 time |
| PERF-05 | 1,000-account reconciliation import | Within batch limits |
| PERF-06 | Sustained write rate | Documented capacity and limits |

## 5. Acceptance gates

D1 may be approved for a banking module only when:

1. Every applicable invariant has an automated test.
2. All concurrency and idempotency tests pass on **remote** D1, not only local.
3. Reconciliation produces a zero unexplained difference on the test dataset.
4. Backup/restore and Time Travel are rehearsed.
5. Performance meets thresholds or a DO/PostgreSQL fallback is chosen.
6. Security review of SQL, guards, webhooks and error mapping is complete.
7. The module passes identical fixtures against Laravel/PostgreSQL.
8. Rollback and incident runbooks exist.
9. Compliance/technology owners sign the module off.

## 6. Evidence format

For each run record:

- date, commit, environment, database id,
- test ids and pass/fail,
- latency samples,
- conflict counts,
- reconciliation difference,
- backup/restore result,
- anomalies and follow-ups,
- reviewer.

Store under `docs/evidence/d1/<date>-<module>.md` and link from the module report.

## 7. Current status against this plan

| Area | Status |
| --- | --- |
| Lending write path (Phase 2) | Local 10/10; remote concurrency, reversal, export/restore, Time Travel passed on dev D1 |
| Deposits/webhooks | Not implemented, not tested |
| Withdrawals/transfers | Not implemented, not tested |
| Accounts/balances | Not implemented, not tested |
| Savings partner accounts | Not implemented, not tested |
| PFM | Not implemented, not tested |
| Reconciliation | Not implemented, not tested |
| Banking performance | Not tested |
| Production approval | **Withheld** |

## 8. Explicit non-claims

- A passing test suite on synthetic data does not approve production use.
- D1 is not the authoritative store of partner-held funds.
- No test in this plan may use real customer data before approval.
- No result may be described as regulatory approval.
