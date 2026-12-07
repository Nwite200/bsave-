# Budget S D1 financial-integrity prototype

**Status: Phase 2 technical gate passed on a dev database; D1 is not approved for production financial data.**

This test-only Worker validates the D1 financial write path before any lending or ledger module is migrated. It contains no customer data. The deployed probe Worker is token-protected and is not an application API.

```bash
npm install --legacy-peer-deps
npm test
```

The schema uses integer kobo, CHECK constraints, unique idempotency keys, guarded batches and CHECK-constrained guard tables. D1 does **not** support `RAISE()` in triggers; the guard-table pattern is required.

## Limits that matter

- A zero-row `UPDATE` does not abort a D1 batch. The prototype writes `last_operation_key` and requires it in the payment trigger.
- The idempotency key is still interpolated after quote escaping. Production must use bound parameters.
- Guard failures currently surface raw `CHECK constraint failed` text. Production must map them to a stable domain error.
- No Laravel module has been ported.

## Probe surface

The dev probe Worker exposes `/probe/reset`, `/probe/repay`, `/probe/reverse` and `/probe/state` behind `Authorization: Bearer <PROBE_TOKEN>`. The token is a Worker secret and is not committed.

Read `../../docs/D1_FINANCIAL_INTEGRITY_REPORT.md` before porting any financial module.
