# Budget S — Banking Platform Planning Pack

**Status:** Draft for review. The commercial/regulatory documents still require sign-off. Application build is authorised under **[PARTNER_DECISION.md](PARTNER_DECISION.md)**: sandbox only until a licensed partner exists.
**Date:** 2026-12-07
**Basis:** existing Budget S at milestone `d61d0a9`, expanded into a digital banking platform.

---

## Read in this order

| # | Document | Purpose |
| --- | --- | --- |
| 00 | [Existing Application Audit](00-EXISTING_APPLICATION_AUDIT.md) | What exists today, what is verified, and the gaps |
| 01 | [Product Requirements](01-PRODUCT_REQUIREMENTS.md) | Banking product scope, journeys, acceptance criteria |
| 02 | [Banking Partner Integration](02-BANKING_PARTNER_INTEGRATION.md) | Partner capabilities, contract, security and discovery questions |
| 03 | [Cloudflare Architecture](03-CLOUDFLARE_ARCHITECTURE.md) | Target Workers/D1/R2/Queues/Workflows design |
| 04 | [D1 Financial Integrity Test Plan](04-D1_FINANCIAL_INTEGRITY_TEST_PLAN.md) | Banking-scope integrity, concurrency and reconciliation tests |
| 05 | [Database Migration Plan](05-DATABASE_MIGRATION_PLAN.md) | PostgreSQL → D1, kobo conversion and cutover |
| 06 | [Banking Operations Workflow](06-BANKING_OPERATIONS_WORKFLOW.md) | Roles, maker-checker, recon, disputes and SLAs |
| 07 | [Regulatory Launch Dependencies](07-REGULATORY_LAUNCH_DEPENDENCIES.md) | Legal, partner, data and go-live checklist |

Supporting evidence:

- [D1 financial integrity report](https://github.com/Nwite200/bsave-/blob/d1-financial-integrity-prototype/docs/D1_FINANCIAL_INTEGRITY_REPORT.md) (on the `d1-financial-integrity-prototype` branch)
- [D1 coordination decision](../ADR-001-D1-COORDINATION.md)
- [Cloudflare migration master plan](../CLOUDFLARE_MIGRATION_MASTER_PLAN.md)
- [Android staging QA](../ANDROID_STAGING_QA.md)
- [Regulatory launch checklist (lending)](../REGULATORY_LAUNCH_CHECKLIST.md)

## Executive summary

1. Budget S today is a tested lending and financial-management application, not a bank.
2. It already has strong foundations to preserve: session auth, CSRF, RBAC, audit, maker-checker, pricing snapshots, immutable ledger, reversals, KYC, Android shell and AI guardrails.
3. Banking adds accounts, deposits, withdrawals, transfers, savings custody, PFM, statements, reconciliation and disputes — none of which exist yet.
4. A licensed partner is mandatory before any of it can hold or move real money.
5. The partner ledger must be authoritative; Budget S records intent, status, accounting and reconciliation.
6. D1 remains unapproved for production financial data until the banking test plan passes.
7. The next deliverable is a partner decision record, not code.

## Current build status

A sandbox banking slice is implemented in the Laravel/React application:

- per-customer sandbox account with an unmistakable `SBX...` account number,
- test deposits, withdrawals, internal transfers and beneficiaries,
- savings goals funded from the sandbox wallet, with private property photos,
- loan repayment from the sandbox wallet,
- double-entry journal postings for every wallet movement,
- per-transaction, daily and monthly outbound limits,
- account statements and CSV download,
- admin trial balance, account and transaction reads,
- idempotent writes, row locking and customer isolation,
- production hard-disabled.

## What must not happen next

- Do not present sandbox balances, accounts or receipts as real.
- Do not credit deposits from screenshots.
- Do not connect live money movement before a partner contract and credentials exist.
- Do not migrate production data or change production DNS.
- Do not remove Laravel/PostgreSQL.
- Do not claim licensing, deposit insurance or regulatory approval.

## Review gate

These documents require sign-off from:

| Reviewer | Focus |
| --- | --- |
| Product owner | Scope, priorities, customer journeys |
| Compliance/legal | Partner model, licensing, disclosures |
| Finance | Ledger, fees, reconciliation |
| Risk | Fraud, limits, step-up |
| Technology | Cloudflare, D1, migration |
| Operations | Support, disputes, SLAs |

After review, the immediate next artefacts are:

1. `PARTNER_DECISION.md` — selected partner, scores, legal opinion, capability gaps.
2. `KYC_TIER_AND_LIMITS.md` — tiers, limits and evidence.
3. `RECONCILIATION_DESIGN.md` — files, matching rules, exception ownership.
4. `API_CONTRACT.md` — finalised request/response and error codes.
5. Updated phase plan with approved scope and dates.
