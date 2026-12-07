# Budget S — Existing Application Audit

**Date:** 2026-12-07
**Verified milestone:** `d61d0a9` — standalone HTTPS staging Android QA build
**Purpose:** establish exactly what exists before expanding Budget S from a lending platform into a digital banking platform.
**Rule:** this audit does not authorise implementation. The documents in this folder must be reviewed first.

---

## 1. What Budget S is today

Budget S is a working lending and financial-management application:

- **Frontend:** React 19 + Vite + TypeScript, 45 `.tsx` files, public site, auth flows, customer portal and admin console.
- **Backend:** Laravel JSON API, 130 routes, session/CSRF auth, RBAC and an audit trail.
- **Database:** PostgreSQL, 51 application tables, decimal money columns and BCMath arithmetic in financial services.
- **Android:** Capacitor 8 shell with bundled React assets, biometric unlock, deep links, offline handling and a standalone QA APK.
- **AI:** Sandra, a page-aware assistant with deterministic intent handlers and an optional local model path.

It is **not** a bank. It does not hold customer funds, issue account numbers, move money between banks, or integrate with a licensed banking partner.

## 2. Inventory

### 2.1 Frontend surfaces

| Area | Present |
| --- | --- |
| Public site | Home, about, personal/business loans, calculator, savings goals, how it works, eligibility, FAQ, contact, support, complaints, privacy, terms |
| Auth | Customer login, staff login, registration, forgot password, two-factor challenge screen, biometric app lock |
| Customer portal | Dashboard, applications and detail, loans and detail, repayments, savings goals and detail, KYC, support, notifications, profile |
| Admin | Dashboard, applications and detail, KYC and detail, loans and detail, products, calculator, customers and detail, leads, payments, collections, overdue, guarantors, deposits, insurance, reports, communications, support, staff and settings, audit logs, AI assistant |
| Shared | Global loading system, brand intro/logo animation, accessible reduced-motion handling |

### 2.2 Backend modules

| Module | Capabilities |
| --- | --- |
| Identity | Sanctum session auth, customer/staff separation, CSRF, roles, 31 permissions, 2FA challenge, WebAuthn credentials, email/phone verification, audit logs |
| Customers and KYC | Profiles, addresses, businesses, consents, guarantors, private documents, KYC records, verification requests |
| Lending | Products, applications, pricing snapshots, maker-checker approval, agreements, loans, schedules, security deposits, insurance |
| Money | Idempotent repayments, component allocation, double-entry ledger, reversals, deposit refunds, trial balance, exports |
| Operations | Collections, overdue and upcoming, reminders, communications, complaints, support, reports |
| Savings | Goals and **planned** contributions only; no custody and no real deposits |
| AI | Page-aware greeting, customer/admin intents, permission checks, masked context, lead capture, action/conversation logs |
| Regulatory | Compliance gate key, live-lending switch, savings-collection switch, simulation messaging |

### 2.3 Roles seeded today

`super_admin`, `admin`, `credit_officer`, `collections_officer`, `compliance_officer`, `support_agent`, `customer`.

These do **not** cover banking operations such as reconciliation, treasury, fraud/risk, accounts, or independent audit.

## 3. What is verified and what is not

| Claim | Status | Evidence |
| --- | --- | --- |
| Laravel API and React app build and run | Verified | Backend suite: 27 tests / 129 assertions recorded; frontend production build |
| Same-origin session/CSRF flow | Verified | Browser login through Laravel and through the Cloudflare staging bridge |
| Android bundle, login, dashboard, AI, deep links, biometric, offline banner | Verified on emulator | `docs/ANDROID_STAGING_QA.md` |
| Physical Android device | **Not verified** | No physical device connected |
| Real KYC/payment/SMS/email providers | **Not connected** | Provider records and adapters exist; no production credentials |
| Real bank accounts, deposits, transfers, withdrawals | **Do not exist** | No account, beneficiary, transfer or bank transaction tables |
| Live lending | **Disabled by design** | `RegulatoryGate` requires approved status plus a server-held key |
| Savings collection | **Disabled by design** | Goals are planning-only; contributions are `planned` |
| D1 financial approval | **Not approved** | Phase 2 technical gate passed on a dev database; production approval withheld |
| Cloudflare-native API | **Partial** | Static assets plus a staging auth slice; no financial endpoints |
| Production deployment | **Not performed** | No production DNS, data or paid services |

## 4. Gaps against the banking product

### 4.1 Product gaps

1. No customer bank account entity, partner account reference or account number.
2. No balance model (ledger vs available) sourced from a licensed partner.
3. No deposits, withdrawals, internal transfers, external transfers or beneficiaries.
4. No bank transaction history, statements or receipts.
5. No savings account held by a partner; goals are intentions only.
6. No income/expense tracking, budgets, categories or personal financial reports.
7. No cards or card controls (correctly absent until an issuer exists).
8. Sandra has no banking intents (balances, transactions, transfers, budgets).

### 4.2 Data and ledger gaps

1. The ledger is lender-centric: cash, loan receivable, security deposits held, income, equity, bad debt and fees. It has no customer deposit liability, partner settlement, suspense, chargeback or bank-fee accounts.
2. Money is stored as PostgreSQL decimals and manipulated with BCMath. The Cloudflare target requires integer kobo plus a documented conversion and rounding policy.
3. `SavingsGoal::plannedTotal()` sums with PHP `float`; this is display-only today but violates the no-flooring rule and must not be copied.
4. No webhook event store, signature verification, replay protection or partner event identifiers.
5. No reconciliation records, exception queue or dispute lifecycle.
6. No idempotency table for outbound transfer instructions beyond ledger idempotency keys.
7. No transaction PIN or step-up challenge for money movement.

### 4.3 Operational gaps

1. No reconciliation officer, finance officer, risk officer, operations manager or auditor roles.
2. No maker-checker workflow for withdrawals, transfers, fee waivers or manual credits.
3. No daily/monthly close, suspense account clearing or partner statement import.
4. No fraud/velocity rules, watchlists or transaction monitoring.
5. No failed-transaction and dispute desks.
6. No partner health monitoring or incident runbook.

### 4.4 Infrastructure gaps

1. No R2 document storage; documents are local/private disk.
2. No Queues, Workflows, Cron Triggers or Durable Objects for banking workloads.
3. Cloudflare API covers health and a staging auth slice only; all financial behaviour still runs in Laravel.
4. Android QA APK delivered as `versionCode 1` while repository release config is `versionCode 24`; physical QA outstanding.
5. The live Cloudflare frontend currently depends on a temporary Laravel tunnel bridge.

## 5. What must be preserved

- Every existing route, screen and workflow listed above.
- Sanctum session semantics, CSRF handling, RBAC and customer isolation.
- Maker-checker approval and pricing snapshots.
- Immutable ledger and reversal-only corrections.
- The regulatory gate and simulation messaging.
- Sandra's refusal to move money or change permissions.
- Android bundled-asset mode, biometric lock, deep links and offline recovery.
- Laravel/PostgreSQL as the reference implementation until parity is proven.

## 6. Highest-risk findings

| Risk | Why it matters | Required response |
| --- | --- | --- |
| No licensed partner | Cannot legally hold funds or issue accounts | Partner discovery and contract before banking build |
| Decimal-to-kobo conversion | Silent rounding or double-posting risk | Conversion spec, property tests, reconciliation |
| D1 concurrency semantics | Zero-row updates do not abort batches; no row locks | Operation-token guards, DO fallback, expanded test plan |
| Webhook trust | Fake deposits and replay are the classic banking fraud | Signature verification, event store, replay protection, partner query |
| Role model too narrow | Banking operations need separation of duties | New roles, maker-checker, least privilege |
| Temporary tunnel | Staging is not durable and is not production architecture | Named tunnel or Workers API before external QA |
| Scope expansion | Banking is far larger than lending | Phased delivery with hard gates |
| AI overreach | Assistant could be asked to move money | Deterministic backend actions, explicit confirmation, no AI execution |

## 7. Audit conclusion

Budget S has a credible, tested lending foundation and a clean separation between customer and staff surfaces. It does **not** yet have any banking capability, and no existing screen should be presented as a bank account or real balance.

The correct next step is documentation and partner discovery, not code. The seven documents in this folder define the product, partner contract, Cloudflare architecture, D1 test plan, migration plan, operations model and regulatory dependencies required before implementation begins.

## 8. Build update — sandbox banking (2026-12-07)

Following the partner/licensing decision, a first banking slice was added to the existing Laravel/React application:

- per-customer sandbox wallet with an unmistakable `SBX...` account number,
- test deposits, withdrawals, internal transfers and beneficiaries,
- savings goals funded from and returned to the sandbox wallet,
- loan repayment from the sandbox wallet,
- idempotent writes, row locking, customer isolation and audit entries,
- production hard-disable in `config/banking.php`.

This does **not** change the audit conclusion about real banking: no licensed partner, real account numbers, real funds, live deposits or external transfers exist. The sandbox is labelled throughout and must never be presented as real money.
