# Cloudflare migration status

**Branch:** `migration/cloudflare-native`
**Date:** 11 December 2026
**Production changed:** No
**Laravel reference app:** Still live on the existing host
**Cloudflare staging:** Deployed and tested for the ledger foundation

> This is not a completed platform migration. Phases 0–8 and the data
> foundation are verified on staging. Phases 9–13 are not complete.
> The live website, portal and Android app still use the existing Laravel API.

---

## 1. Completed and verified

### Phase 0 — audit, backup, classification

| Item | Result |
|---|---|
| Route inventory | **214 routes** / **208 API routes** captured in `cloudflare/inventory/routes.json` |
| Table inventory | **74 tables**, **1,010 rows** captured in `cloudflare/inventory/tables.json` |
| SQLite backup | `~/bsave-backups/2026-12-11/database.sqlite` |
| PostgreSQL backup | `~/bsave-backups/2026-12-11/budget_s.sql` |
| SHA-256 | `07028c5904156cd4a8cc50a274ca7552d54704a81f6079e3dabf012055c13f07` |
| Baseline Laravel tests | **79 passed, 480 assertions** |
| Data classification | All current records are demo/test/simulation; `is_demo = 1` in D1 |
| Demo flags | `data_classification` table in D1 |
| Sensitive exclusions | Sessions, tokens, password resets, webhook payloads, audit/communication logs excluded from staging import |

### Phase 1 — Cloudflare foundation

| Service | Resource |
|---|---|
| Worker | `bsave-cloudflare-staging` |
| Staging URL | `https://bsave-cloudflare-staging.easterntechexpo.workers.dev` |
| Health | `/health` → 200, D1 `ok` |
| D1 | `bsave-cloudflare-staging` · `e9c84958-6c5a-411b-88ca-1d8243cde11c` |
| D1 schema | 74-table Laravel schema + demo classification migration |
| Durable Object | `LedgerDO` (SQLite-backed, NGN) |
| R2 | `bsave-documents-staging` (private; put/get verified) |
| Queue | `bsave-events-staging` with DLQ `bsave-events-dlq`; producer + consumer verified |
| Cron | `*/5 * * * *` |
| Secrets | `STAGING_TOKEN` set as a Worker secret; local `.dev.vars` is gitignored |
| CORS | Budget Save production hosts + localhost:5175 |
| Production routing | Unchanged |

### Phase 2 — authoritative ledger

Implemented in `cloudflare/src/ledger/LedgerDO.ts`:

- Integer kobo only; no floating-point arithmetic.
- Append-only journal entries and lines.
- Balanced double-entry validation.
- Unique idempotency keys.
- Account-level currency checks.
- Negative-balance prevention for asset/liability/equity accounts.
- Atomic postings through `transactionSync`.
- Transfers.
- Reversals as new entries, never edits.
- Trial balance.
- Single-threaded Durable Object serialization.

Staging integration test `cloudflare/test/ledger-smoke.mjs` passed:

```json
{
  "ok": true,
  "duplicate": true,
  "concurrent": [
    { "status": 200, "error": null },
    { "status": 400, "error": "insufficient_funds" }
  ],
  "wallet_final_kobo": 40000,
  "trial_balanced": true,
  "total_debit_kobo": 440000
}
```

This proves:

- duplicate idempotency does not post twice
- insufficient funds are rejected
- two simultaneous 60,000 debits from a 100,000 balance cannot both succeed
- reversal restores the balance
- the trial balance remains balanced

### Phase 10 — data foundation (partial)

- Full SQLite schema applied to D1.
- Core demo data imported: **657 changes**.
- Counts match the source for included tables:

```text
users                    12
customers                 7
loans                     3
loan_schedules           21
savings_goals             3
bank_journal_entries     42
sandbox_transactions     38
payout_requests           3
vip_investments           1
audit_logs                0  (excluded pending PII review)
```

- Export script: `cloudflare/scripts/export-sqlite.py`.
- Demo flags and classification table: `cloudflare/migrations/0002_demo_classification.sql`.
- KYC document files are **not** yet moved to R2; only metadata is imported.
- No financial reconciliation between Laravel ledger and DO ledger yet.

---

## 2. Not completed

These phases require substantial implementation and are **not** claimed as done:

| Phase | Status |
|---|---|
| 3 — Authentication, registration, sessions, RBAC, KYC | **Verified on staging** |
| 4 — Customer banking, balances, transfers, statements, receipts | **Verified on staging** |
| 5 — Savings, loans, approvals, repayments | **Verified on staging** |
| 6 — ALATPay and Wema migration | **ALATPay verified in mock mode; Wema payouts implemented but gated off** |
| 7 — VIP, Ajo, daily savings, bills, cards, dividends | **Customer features verified; dividends have no source table/route** |
| 8 — Admin/staff portal API | **Core admin APIs verified** |
| 9 — Website/portal/Android API cutover | **Compatibility aliases and coverage report; traffic not switched** |
| 10 — Full data/document migration and reconciliation | **R2 document flow + ledger reconciliation verified; existing files and real Laravel ledger still pending** |
| 11 — Full auth, CSRF, rate limiting, Access, monitoring | **Custom session/CSRF/RBAC, rate limits and security headers; Access not configured** |
| 12 — End-to-end platform tests | **Full staging E2E script passes** |
| 13 — Production cutover | **Runbook and production template only; not executed** |

### Phase 3 — authentication and KYC (verified)

`cloudflare/test/phase3-smoke.mjs` passes against staging:

- customer and staff login, logout and `/api/auth/me`
- custom session cookie + CSRF double-submit protection
- role/permission checks (`/api/admin/ping` 403 for customers)
- profile read/update and KYC status
- KYC identity submission with HMAC fingerprints and BVN/NIN last4 only
- duplicate BVN/NIN linking rejected
- registration creating user, customer, sandbox account, consents and ledger wallet
- missing CSRF returns 419 and logout invalidates the session

### Phase 4 — customer banking (verified)

`cloudflare/test/banking-smoke.mjs` passes against staging:

- sandbox dashboard, balances and account presentation
- deposits posted to the Durable Object ledger, with duplicate protection
- transfers between sandbox accounts with PIN verification
- withdrawals with PIN verification and insufficient-funds rejection
- transaction history, filters, totals and statement opening/closing balances
- beneficiary create/list/delete
- transaction PIN set/status
- trial balance remains balanced after every operation

### Phase 5 — savings, loans and repayments (verified)

`cloudflare/test/phase5-smoke.mjs` passes against staging:

- deterministic public loan quotes with schedule components summing to the quote
- savings goal creation, funding, duplicate-safe contributions and withdrawals
- loan application, KYC gate, credit-officer approval and customer acceptance
- security deposit withheld from principal on disbursement
- admin disbursement posted to the Durable Object ledger
- customer repayments allocated across interest, insurance, annual charge and principal
- loan completion, security deposit `refund_pending`, payment receipts
- maker-checker enforcement (approver cannot disburse the same loan)
- role denial for staff without `loans.disburse`
- trial balance remains balanced

### Phase 6 — ALATPay collections and Wema payout gating (verified)

`cloudflare/test/phase6-smoke.mjs` passes against staging:

- ALATPay static wallet overview, KYC/BVN fingerprint gate and consent
- mock wallet creation and OTP activation, with BVN never returned
- staging-simulated collection credited to the Durable Object ledger
- duplicate provider transaction ids do not credit twice
- invalid webhook signatures are rejected; valid signatures are logged and processed idempotently
- payout config, bank list and name enquiry remain disabled until Wema is verified
- payout creation returns 423 while `WEMA_PAYOUT_MODE=disabled`
- trial balance remains balanced

The Wema payout state machine was additionally exercised in temporary mock mode
(`pending → processing → successful`, simulated decline with ledger reversal,
and simulated timeout reconciled on refresh). The deployed staging configuration
is back to `WEMA_PAYOUT_MODE=disabled`. Live Wema calls still require the official
payout specification, credentials and `WEMA_PAYOUT_VERIFIED=true`; no live
payload or encryption scheme has been invented.

### Phase 7 — bills, cards, VIP, Ajo and daily savings (verified)

`cloudflare/test/phase7-smoke.mjs` passes against staging:

- 7 bill categories copied from the Laravel sandbox catalog, identifier validation and sandbox payments
- airtime, data-plan and prepaid-electricity payments with duplicate protection, tokens and units
- virtual card create, masked list, PIN-protected details, freeze and termination
- VIP Investment creation with verified-KYC gate, 2.5% monthly terms and idempotency
- Ajo group creation with creator membership, unique member phones and pending approval
- daily savings account summary and history
- trial balance remains balanced

Dividends are not implemented because the Laravel reference has no dividend
table or route. They should not be invented.

### Phase 8 — admin/staff API (verified)

`cloudflare/test/phase8-smoke.mjs` passes against staging:

- admin dashboard summary
- customer search/detail
- KYC queue, detail, approval and rejection (fingerprints never returned)
- Ajo approval with schedule generation and rejection
- daily savings list and idempotent field-officer credit with one-per-day control
- sandbox account/transaction reporting and trial balance
- payout, ALATPay and VIP admin lists
- VIP monthly payout advance through 12 months, principal return and completion
- portfolio report and worker audit log
- payment reversal restoring schedules, loan totals and wallet balance
- security-deposit refund after loan completion
- collections summary, overdue and upcoming schedules, payment reporting
- in-app notifications: welcome, deposit, transfer, withdrawal, bill, loan,
  KYC and deposit-refund alerts, with read and read-all controls
- customer addresses, business details, guarantors and private R2 selfie capture
- savings goal updates, CSV summaries and R2-backed goal images
- customer complaints and admin support resolution
- public contact/complaint forms, FAQ and POST loan quote compatibility
- admin customer notes/score updates and staff messages
- leads and communication template/broadcast queues (staging provider only)
- settings read/update with live-lending and regulatory-status guards
- loan product create/update/toggle and public visibility
- collections report, security-deposit and insurance listings
- trial balance remains balanced

### Phase 9 — client compatibility (partial)

- Added aliases used by the current clients: `/api/user`, `kyc/submit`,
  `savings-goals/:id/contributions`, `applications/:id/cancel` and
  `payments/:id/receipt`.
- Added `cloudflare/inventory/coverage.md` with implemented and missing groups.
- No production DNS, website, portal or Android traffic has been switched.

### Phase 10 — documents and reconciliation (partial)

- New KYC document uploads are stored in private R2 and served through
  authenticated download routes; object paths are never returned.
- Admin document review approves or rejects metadata.
- `/api/admin/reconciliation` compares D1 wallet balances, savings goals and
  loan schedules with the authoritative Durable Object ledger.
- Demo opening balances are recorded in `ledger_openings` so a repeated
  bootstrap cannot double-credit wallets or goals.
- Existing Laravel KYC files still need migration, and the real Laravel bank
  ledger still needs a formal reconciliation.

### Phase 11 — security (partial)

- Custom session cookies, CSRF double-submit checks, RBAC permissions,
  login/registration rate limits, PIN verification and audit logging.
- Password and transaction-PIN hashing use native WebCrypto PBKDF2-SHA256 in
  staging, with bcrypt fallback for existing Laravel hashes. Legacy bcrypt
  hashes are rehashed to PBKDF2 after a successful sign-in.
- JSON and CORS responses now include `nosniff`, frame denial, referrer policy,
  permissions policy and HSTS on HTTPS.
- Cloudflare Access is still not configured because the current API token
  cannot manage Zero Trust applications.
- `/api/staging/*` endpoints are staging-only and must never be created in
  production.

### Phase 12 — end-to-end tests

`cloudflare/scripts/run-staging-e2e.sh` runs the ledger, Phase 3, 4, 5, 6, 7, 8
and 10 suites against staging. All suites currently pass.

### Phase 13 — cutover preparation

- `docs/CLOUDFLARE_CUTOVER_RUNBOOK.md` defines go/no-go gates, data migration,
  DNS switch, rollback and post-cutover checks.
- `cloudflare/wrangler.production.example.jsonc` is a template only.
- No production Worker, DNS or secret has been changed.
- First sign-in by a legacy bcrypt user still pays the bcrypt cost. Production
  should use Workers Paid, or pre-rehash users before cutover, so the legacy
  fallback cannot hit free-plan CPU limits.

### Worker endpoints currently exposed

```text
GET  /health
GET  /api/public/config
GET  /api/public/products
GET  /api/public/quote
POST /api/public/quote
POST /api/public/contact
POST /api/public/complaints
GET  /api/public/faqs

GET  /sanctum/csrf-cookie
POST /api/auth/login
POST /api/auth/staff/login
POST /api/auth/register
GET  /api/auth/me
POST /api/auth/logout

GET  /api/customer/profile
PUT  /api/customer/profile
GET  /api/customer/kyc
POST /api/customer/kyc/identity

GET  /api/customer/banking
GET  /api/customer/banking/transactions
GET  /api/customer/banking/statement
GET  /api/customer/banking/statement/download
GET  /api/customer/banking/pin
POST /api/customer/banking/pin
POST /api/customer/banking/deposit
POST /api/customer/banking/withdraw
POST /api/customer/banking/transfer
GET  /api/customer/banking/beneficiaries
POST /api/customer/banking/beneficiaries
DELETE /api/customer/banking/beneficiaries/:id

GET  /api/customer/savings-goals
POST /api/customer/savings-goals
GET  /api/customer/savings-goals/:id
POST /api/customer/savings-goals/:id/status
POST /api/customer/banking/savings-goals/:id/fund
POST /api/customer/banking/savings-goals/:id/withdraw

GET  /api/customer/applications
POST /api/customer/applications
GET  /api/customer/applications/:id
POST /api/customer/applications/:id/accept
GET  /api/customer/loans
GET  /api/customer/loans/:id
GET  /api/customer/loans/:id/settlement
POST /api/customer/loans/:id/repay
GET  /api/customer/payments
GET  /api/customer/dashboard
POST /api/customer/addresses
PUT  /api/customer/addresses/:id
POST /api/customer/businesses
POST /api/customer/guarantors
POST /api/customer/kyc/face
GET  /api/customer/daily-savings
GET  /api/customer/complaints
POST /api/customer/complaints
PUT  /api/customer/savings-goals/:id
GET  /api/customer/savings-goals/:id/summary
POST /api/customer/savings-goals/:id/images
GET  /api/customer/savings-goals/:id/images/:imageId
DELETE /api/customer/savings-goals/:id/images/:imageId
GET  /api/customer/cards
POST /api/customer/cards
POST /api/customer/cards/:id/details
PATCH /api/customer/cards/:id
DELETE /api/customer/cards/:id
GET  /api/customer/bills/catalog
POST /api/customer/bills/validate
POST /api/customer/bills/pay
GET  /api/customer/bills/payments
GET  /api/customer/bills/payments/:id
GET  /api/customer/vip-investments
POST /api/customer/vip-investments
GET  /api/customer/vip-investments/:id
GET  /api/customer/ajo-groups
POST /api/customer/ajo-groups

GET  /api/notifications
POST /api/notifications/:id/read
POST /api/notifications/read-all

GET  /api/customer/alatpay
POST /api/customer/alatpay/wallet
POST /api/customer/alatpay/wallet/verify
POST /api/customer/alatpay/sync
GET  /api/customer/alatpay/collections
POST /api/webhooks/alatpay

GET  /api/customer/payouts/config
GET  /api/customer/payouts/banks
POST /api/customer/payouts/name-enquiry
GET  /api/customer/payouts
POST /api/customer/payouts
GET  /api/customer/payouts/:id
POST /api/customer/payouts/:id/refresh

GET  /api/admin/ping
GET  /api/admin/dashboard
GET  /api/admin/customers
GET  /api/admin/customers/:id
PUT  /api/admin/customers/:id
POST /api/admin/customers/:id/message
GET  /api/admin/leads
PUT  /api/admin/leads/:id
GET  /api/admin/communications
PUT  /api/admin/communications/templates/:id
POST /api/admin/communications/broadcast
GET  /api/admin/kyc
GET  /api/admin/kyc/:customerId
POST /api/admin/kyc/:customerId/verify
POST /api/admin/kyc/:customerId/reject
GET  /api/admin/ajo-groups
POST /api/admin/ajo-groups/:id/approve
POST /api/admin/ajo-groups/:id/reject
GET  /api/admin/daily-savings
POST /api/admin/daily-savings/credit
GET  /api/admin/banking/accounts
GET  /api/admin/banking/transactions
GET  /api/admin/banking/trial-balance
GET  /api/admin/payouts
GET  /api/admin/payouts/:id
POST /api/admin/payouts/:id/reconcile
GET  /api/admin/alatpay
POST /api/admin/alatpay/wallets/:id/sync
GET  /api/admin/vip-investments
POST /api/admin/vip-investments/:id/advance
GET  /api/admin/reports/portfolio
GET  /api/admin/reports/collections
GET  /api/admin/security-deposits
GET  /api/admin/insurance
GET  /api/admin/settings
PUT  /api/admin/settings
GET  /api/admin/products
POST /api/admin/products
PUT  /api/admin/products/:id
POST /api/admin/products/:id/toggle
GET /api/admin/reports/trial-balance
GET  /api/admin/audit-logs

GET  /api/admin/applications
GET  /api/admin/applications/:id
POST /api/admin/applications/:id/approve
POST /api/admin/applications/:id/reject
GET  /api/admin/loans
GET  /api/admin/loans/:id
POST /api/admin/loans/:id/disburse
POST /api/admin/loans/:id/deposit/refund

POST /api/staging/bootstrap-ledger
POST /api/staging/customers/:id/kyc/verify   (staging token only)
POST /api/staging/alatpay/collections        (staging token only)

POST /api/ledger/accounts
GET  /api/ledger/accounts
GET  /api/ledger/accounts/:id/balance
POST /api/ledger/post
POST /api/ledger/transfer
POST /api/ledger/reverse
GET  /api/ledger/trial-balance
GET  /api/ledger/entries/:id
```

It does **not** yet serve bills, cards, Ajo, daily savings, VIP, dividends,
Wema payouts, admin reporting or the full Android/website contract.

---

## 3. Why the full migration is not complete

The Laravel reference contains:

- 214 routes
- 208 API routes
- 44 controllers
- 61 models
- 74 tables
- 21 services
- session/CSRF auth, WebAuthn, 2FA, transaction PIN
- KYC documents and identity workflows
- two ledger implementations
- loans, savings, bills, cards, Ajo, daily savings, VIP
- ALATPay collections and Wema payout state machines
- admin/staff permissions and reporting

A complete Workers/D1/DO rewrite is a multi-month programme. It cannot be
honestly completed in one session. The correct next step is to continue the
phased migration from the tested ledger foundation, not to switch production
traffic to an incomplete API.

---

## 4. Staging verification commands

```bash
# Health
curl https://bsave-cloudflare-staging.easterntechexpo.workers.dev/health

# Public config
curl https://bsave-cloudflare-staging.easterntechexpo.workers.dev/api/public/config

# Ledger, Phase 3, Phase 4 and Phase 5 smoke tests
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/ledger-smoke.mjs
node cloudflare/test/phase3-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/banking-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/phase5-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" \
ALATPAY_WEBHOOK_SECRET="$(cat /tmp/bsave-alatpay-webhook-secret)" \
  node cloudflare/test/phase6-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/phase7-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/phase8-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/phase8-finance-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/phase8-config-smoke.mjs
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" node cloudflare/test/phase10-smoke.mjs

# Full suite
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" \
ALATPAY_WEBHOOK_SECRET="$(cat /tmp/bsave-alatpay-webhook-secret)" \
  cloudflare/scripts/run-staging-e2e.sh
```

The staging token is **not** in Git. Do not commit it.

---

## 5. Security notes

- R2 bucket is private; no public object URL.
- D1 contains demo/test data only; real records must be imported with
  `is_demo = 0` after verification.
- Sessions, personal access tokens, password resets, webhook payloads, audit
  logs and communication logs were excluded from the staging import.
- The staging API uses a single staging token, not production authentication.
- Cloudflare Access is not configured yet.
- No Wema live payouts; no real-money movement.
- The production Worker, DNS, Laravel database and APK were not changed.

---

## 6. Remaining blockers

1. **Full rewrite effort.** Phases 3–9 need a dedicated implementation period.
2. **Wema payout specification.** The public developer portal does not expose
   the payout schema; live payouts remain disabled.
3. **Cloudflare Access.** The current API token cannot configure Zero Trust
   Access; the staff portal still needs an Access application and policy.
4. **Android verification.** A real-device login/transfer test against staging
   is still required.
5. **Financial reconciliation.** The Laravel ledger and the new DO ledger have
   not been reconciled in shadow mode.
6. **KYC documents.** Files still live on the Laravel host; they must move to R2
   with signed access before customer cutover.
7. **D1/DO performance at scale.** Current tests are functional, not load tests.

---

## 7. Cost estimate

At the current staging scale:

| Service | Estimated |
|---|---:|
| Workers | $0–$5 |
| D1 | < $1 |
| Durable Objects | $0–$5 |
| R2 | $0 (under free tier) |
| Queues | < $1 |
| Cron | included |
| **Total** | **~$0–$12/month** |

Production with real traffic should budget **$5–$50/month** before support,
email/SMS, KYC provider and monitoring costs.

---

## 8. Production cutover checklist

- [ ] Auth/session/RBAC parity
- [ ] Customer/account APIs
- [ ] Banking and transfer APIs
- [ ] Loans/savings/repayments parity
- [ ] ALATPay webhook parity
- [ ] Wema payout spec and sandbox tests
- [ ] Admin/staff APIs and permissions
- [ ] Website/portal/Android staging tests
- [ ] Data reconciliation and document migration to R2
- [ ] Shadow ledger comparison and sign-off
- [ ] Cloudflare Access and WAF
- [ ] Backups, restore drill, monitoring
- [ ] Explicit production approval

Until all of these pass, the Laravel app remains the production reference.
