# ADR-001: D1 coordination model for financial writes

**Status:** Accepted for Phase 3 staging. Production approval still required.
**Date:** 2026-12-07
**Related:** `D1_FINANCIAL_INTEGRITY_REPORT.md`, `CLOUDFLARE_MIGRATION_MASTER_PLAN.md`

## Context

Budget S currently posts repayments inside PostgreSQL transactions with row
locks, foreign keys and triggers. Cloudflare D1 provides batched statements, but:

- a zero-row `UPDATE` does **not** abort a D1 batch;
- there are no interactive transactions and no `SELECT ... FOR UPDATE`;
- triggers cannot use `RAISE()`, so guarded failures are expressed as a CHECK
  violation on a guard table;
- each guarded repayment currently costs several D1 round-trips.

The Phase 2 prototype proved, on a remote dev database, that a guarded batch can
preserve single-posting, double-entry balance, schedule consistency and full
reversal parity under concurrent requests.

## Options considered

### A. D1 + operation-token guards (chosen)

Every guarded write batch starts with a conditional update that writes a unique
`last_operation_key`, and a trigger requires that key before dependent rows may
be inserted. Zero-row outcomes are therefore converted into an aborted batch.

- **Pros:** no extra runtime component; proven locally and remotely; simple
  operational model; cheap at low contention.
- **Cons:** the service must build the whole write as one batch; every invariant
  needs an explicit guard; conflict errors must be mapped; read-then-write
  latency grows with statement count.

### B. D1 + one Durable Object per loan

A Durable Object serialises all writes for a loan, so the handler can read,
validate and write without optimistic contention.

- **Pros:** removes retry/conflict loops, natural place for per-loan state,
  scales with loan count.
- **Cons:** new stateful component to design, secure, migrate and observe; a
  second source of truth unless all writes are forced through it; DO storage and
  D1 must be reconciled on failure; more operational cost.

### C. Managed PostgreSQL

Keep transactional semantics and port only the edge/static layers.

- **Pros:** closest parity with the reference implementation; mature tooling.
- **Cons:** leaves the Cloudflare-native goal only partly met; another managed
  service and connection-pooling design.

## Decision

Use **Option A** for the Phase 3 staging API and for the first financial modules.

Durable Objects are **not** introduced yet. They remain a documented fallback if
measurements cross the thresholds below. Managed PostgreSQL remains the fallback
if D1 cannot meet the invariants at realistic load.

## Mandatory rules for Option A

1. Every financial mutation is a single `db.batch()`.
2. The first statement performs the guarded transition and writes a unique
   `last_operation_key`.
3. Dependent inserts are gated by a trigger that requires the operation key.
4. Every conditional invariant has an explicit guard table; never rely on a
   zero-row update to abort.
5. All money is integer kobo; no floating point.
6. All request values are bound parameters; no SQL string interpolation.
7. Guard failures map to stable domain errors; SQL internals are never returned.
8. Retries are allowed only with the same idempotency key; no blind write retry.
9. A batch that returns success must be re-read and verified before a response is
   treated as posted.
10. Every new module ships with concurrency, reversal and restore tests.

## When to revisit

Revisit this decision if any of the following is observed in staging:

- guarded-write conflict rate above 5% at expected peak concurrency;
- repayment p95 above 500 ms measured inside the Worker (not client RTT);
- a financial rule cannot be expressed as a single guarded batch;
- a cross-loan or cross-ledger invariant requires serialisation;
- D1 Time Travel retention or export size becomes operationally limiting.

## Consequences

- Handlers are batch-shaped, not interactive-transaction-shaped.
- Domain services must expose `RepaymentConflict`-style outcomes and clients must
  retry idempotently.
- The probe Worker and its fixtures are development-only and must not ship as a
  public API.
- D1 production approval is still withheld pending module-level Laravel parity,
  security review, staging rehearsal and production-scale load evidence.
