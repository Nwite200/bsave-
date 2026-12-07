# Partner and Licensing Decision

**Status:** Decided direction; commercial partner not yet selected.
**Date:** 2026-12-07
**Supersedes:** the “wait for partner before any build” gate in `README.md`.

## Decision

1. **Now:** Budget S delivers banking through an appropriately licensed bank or banking-as-a-service partner. The partner issues accounts, holds funds and executes regulated transactions.
2. **Later:** Budget S may obtain its own licence. The platform must be able to switch the licensed entity without rewriting the product.
3. **Build now:** application code, data model, partner adapter, operations tooling and customer experience can be built before a partner is signed. Real money movement remains disabled until a partner agreement and credentials exist.
4. **Never:** no simulated balances, account numbers, deposits, transfers or receipts are shown as real in staging or production. Development sandboxes must be explicitly labelled and never customer-facing.

## Architecture consequences

- `BankingPartner` is an interface, not a hard-coded vendor.
- A `NullBankingPartner` is the default. It returns “partner not configured” and never fabricates data.
- Partner-specific adapters are added only when official documentation and sandbox credentials exist.
- The active partner, environment and capabilities are configuration, not code branches in controllers.
- Customer accounts store partner-issued references. Budget S never generates an account number.
- The partner ledger remains authoritative. Budget S stores verified snapshots, intents, statuses and reconciliation records.
- Switching from partner to own licence later means:
  - onboarding a new adapter for the licensed entity,
  - migrating or re-papering customer accounts under the new entity,
  - reconciling and closing partner-held balances,
  - retaining the same internal account, transaction and statement contracts.

## What can be built without a partner

| Capability | Build now? | Notes |
| --- | --- | --- |
| Partner adapter interface and null adapter | Yes | No fabricated data |
| Banking schema and migrations | Yes | Synthetic/dev tests only |
| Accounts/transactions read APIs | Yes | Empty/disabled until partner connected |
| Transfer/withdrawal initiation flow | Yes, disabled | Returns a clear configuration error until enabled |
| Webhook ingestion with signature verification | Yes | Signature key required to enable |
| Personal finance: income, expenses, budgets, reports | Yes | Does not require a bank partner |
| Savings goals expansion | Yes | Planning only, no custody |
| Admin banking operations UI | Yes | Disabled states until data exists |
| Real account opening, deposits, transfers | **No** | Requires partner contract, API and credentials |
| Cards | **No** | Requires issuer |

## Licence-path requirements

When Budget S pursues its own licence:

- Customer terms must identify the licensed entity correctly at all times.
- Account ownership and fund custody must transfer only through an approved migration.
- Partner exit terms, data portability and wind-down must be agreed up front.
- Regulatory capital, safeguarding, reporting and audit obligations become Budget S’s.
- The adapter and reconciliation model must support both “partner ledger” and “own ledger” modes.

## Current build scope

This decision authorises the banking foundation and personal-finance modules. It does **not** authorise live money movement, simulated customer balances, production data migration or a public claim of banking services.
