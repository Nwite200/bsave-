# Budget S D1 financial-integrity prototype

**Status: local prototype passed; D1 is not approved for production.**

This test-only Worker/service validates the D1 financial write path before any lending or ledger module is migrated. It is not deployed as an application API and contains no customer data.

```bash
npm install --legacy-peer-deps
npm test
```

The D1 schema uses integer kobo, CHECK constraints, unique idempotency keys, guarded batches and a CHECK-constrained `guard_fail` trigger pattern. D1 does **not** support `RAISE()` in triggers; the guard-table pattern is required.

Read `../../docs/D1_FINANCIAL_INTEGRITY_REPORT.md` before porting any financial module.

Key blocker: D1 batch statements do not automatically abort when an `UPDATE` matches zero rows. The prototype uses an explicit `last_operation_key` guard; a production design must prove this or use a Durable Object/alternative database.
