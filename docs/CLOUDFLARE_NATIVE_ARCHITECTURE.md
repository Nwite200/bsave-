# Budget S — Cloudflare-Native Architecture Audit

**Status:** Read-only architecture audit. No Cloudflare resource, D1 prototype or production change has been created.
**Companion:** `docs/CLOUDFLARE_MIGRATION_MASTER_PLAN.md`
**Reference system:** Laravel 12 + PostgreSQL 16

---

## 1. Executive summary

Budget S is a modular monolith with a React SPA and a Laravel JSON API. The domain is well separated into services, but the current implementation relies heavily on PostgreSQL transactions, row locks, Eloquent relationships and Laravel middleware. Those are the areas that cannot be copied directly to Workers + D1.

The safest Cloudflare-native shape is:

- Workers Static Assets for the existing React build.
- A modular Workers API using explicit repositories and service functions.
- D1 only after the Phase 2 financial-integrity gate; integer kobo for money.
- A narrowly scoped Durable Object or equivalent serialisation strategy if D1 cannot prove concurrency safety for repayments/ledger posting.
- R2 for private documents.
- Queues/Workflows/Cron for asynchronous and long-running work.
- Workers AI strictly optional; Sandra remains rules-first and non-authorising.

The existing Laravel API remains the reference implementation and parity oracle. No module is retired until its Workers replacement passes parity, security and recovery tests.

---

## 2. Existing component map

### 2.1 Controllers → Workers modules

| Laravel controller/area | Responsibility | Proposed Workers module |
| --- | --- | --- |
| `PublicController` | config, products, FAQs, quote, contact, public complaint | `public` |
| `AuthController` | registration, customer/staff login, 2FA, email/phone codes, password reset, `me`, logout | `auth` / `sessions` |
| `WebAuthnController` | options/register/login/revoke | `auth/webauthn` |
| `CustomerController` | dashboard, profile, addresses, businesses, guarantors, KYC, documents | `customers`, `kyc`, `documents` |
| `CustomerLoanController` | applications, loans, schedules, settlement, payments, receipts | `lending/customer` |
| `SavingsGoalController` | planning goals, planned contributions, summary | `savings` |
| `ComplaintController`, `NotificationController` | support inbox and notifications | `support`, `notifications` |
| `AiController`, `VoiceController` | Sandra chat/greeting/history, optional speech | `ai`, `voice` |
| `AdminDashboardController` | metrics, queues, search | `admin/dashboard` |
| `AdminCustomerController` | customer administration | `admin/customers` |
| `AdminKycController` | KYC review, document review/download | `admin/kyc` |
| `AdminApplicationController` | application review/assign/approve/reject/quote | `admin/applications` |
| `AdminLoanController` | loans, disbursement, payments, reversal, deposit refund, settlement | `admin/loans` |
| `AdminCollectionsController` | payments, overdue, upcoming, deposits, insurance | `admin/collections` |
| `AdminProductController` | loan products | `admin/products` |
| `AdminReportController` | portfolio, collections, trial balance, CSV | `admin/reports` |
| `AdminCommunicationController` | templates, broadcasts | `admin/communications` |
| `AdminLeadController` | AI leads | `admin/leads` |
| `AdminSupportController` | complaints/messages | `admin/support` |
| `AdminStaffController` | staff, roles, branches | `admin/access` |
| `AdminSettingsController` | settings, regulatory gate | `admin/settings`, `regulatory` |
| `AdminAuditController` | audit listing | `admin/audit` |
| `CsrfTokenController` | staging cross-origin CSRF token | `auth/csrf` |
| Middleware: `EnsureAdminAccess`, `EnsureCustomer`, `EnsurePermission` | role/ownership guards | shared worker authorisation guards |
| `StagingAccess` | temporary staging Basic Auth | **not a production component**; Cloudflare Access or a staging-only Worker gate |

### 2.2 Models → D1 tables

The Laravel model layer (`User`, `Customer`, `Loan`, `LoanApplication`, `LoanSchedule`, `PaymentRecord`, `LedgerTransaction`, `SecurityDeposit`, `CustomerDocument`, `SavingsGoal`, `AiConversation`, etc.) maps to explicit D1 SQL tables. Do not attempt to recreate Eloquent relationships as ORM magic; use repositories with explicit joins and ownership predicates.

Key groups:

- Identity: `users`, `roles`, `permissions`, `role_permissions`, `sessions`, `two_factor_challenges`, `webauthn_credentials`, `personal_access_tokens` (if retained).
- Customer/KYC: `customers`, `customer_addresses`, `customer_consents`, `customer_documents`, `customer_kyc_records`, `verification_requests`, `businesses`, `guarantors`.
- Lending: `loan_products`, `loan_applications`, `loan_approvals`, `loans`, `loan_schedules`, `security_deposits`, `insurance_records`, `loan_transactions`.
- Money: `payment_records`, `repayment_allocations`, `ledger_accounts`, `ledger_transactions`, `ledger_entries`.
- Operations: `notifications`, `message_templates`, `communication_logs`, `complaints`, `contact_messages`, `audit_logs`, `leads`, `savings_goals`, `savings_contributions`.
- AI: `ai_conversations`, `ai_messages`, `ai_action_logs`.

### 2.3 Database and type translation risks

| PostgreSQL | D1/SQLite concern |
| --- | --- |
| `numeric(15,2)` money | SQLite numeric affinity can be float-like. **Use integer kobo** in D1 and TypeScript. |
| `numeric(6,4)` rates | Store integer basis points or fixed-scale text; never JS floats. |
| `bigint` IDs/sequences | Use integer primary keys with an explicit sequence-like allocator or UUID/TEXT IDs. |
| `json/jsonb` | TEXT JSON; validate/serialise in app; no JSONB operators. |
| `boolean` | INTEGER 0/1 with explicit conversion. |
| `timestamp with time zone` | Store UTC ISO text or Unix milliseconds with a documented convention. |
| `ilike` | SQLite `LIKE` (case-insensitive only for ASCII) or FTS/index strategy. |
| `SELECT ... FOR UPDATE` | Not available. Requires guarded writes, D1 batch atomicity and/or Durable Object serialisation. |
| Interactive transactions | Not available. A request-level multi-step operation must be one D1 batch or a deliberately designed Workflow/DO flow. |
| Foreign keys | Must be enabled and explicitly tested in D1; do not assume identical PostgreSQL cascade behavior. |
| Partial unique indexes | Verify SQLite/D1 support and migration syntax. |
| Migrations | D1 migrations are forward/rollback scripts; no Laravel schema builder. |

### 2.4 Services → Worker services

| Service | Current behavior | Workers approach |
| --- | --- | --- |
| `LoanCalculator` | BCMath; 6% monthly interest, 5% insurance, 5% annual charge, 10% deposit; final-instalment residual | TypeScript integer-kobo calculator; identical rounding and schedule test vectors |
| `LoanApplicationService` | product bounds, pricing snapshot, status transitions, maker-checker, agreement, loan creation | service + repository; guarded status updates; snapshot immutability |
| `RepaymentService` | transaction + `lockForUpdate`; idempotent payment; oldest-first allocation; reversal; recompute | D1 batch/DO; compare-and-set guards; no retry without checking commit |
| `LedgerService` | balanced journal; unique idempotency; immutable posted transaction; reversal | single batch for transaction + entries; unique key; reversal journal; no update of posted rows |
| `CommunicationService` | log-only queue; dedupe key; masked recipient | Queue producer; idempotent consumer; provider adapter; never claim delivery without provider confirmation |
| `NotificationService` | in-app notification row | D1 notification + realtime/queue delivery |
| `ReminderService` | offsets, dedupe, in-app/email | Cron Trigger + Queue; date key + dedupe key |
| `AuditLogger` | actor/action/before/after/IP/UA/request ID | append-only audit table + redacted structured logs |
| `RegulatoryGate` | status + server-held compliance key | secret binding; operator-only activation; fail closed |
| `AssistantService` | intent/rules/tools, permission-scoped queries, lead capture | deterministic Worker service; D1 read-only tools; no financial writes |
| Voice adapters | optional Whisper/Piper | browser voice first; optional Workers AI/audio adapter only if approved |

### 2.5 Background work

Current Laravel scheduler:

- `reminders:dispatch` daily 08:00 Africa/Lagos.
- `loans:refresh-statuses` daily 00:15 Africa/Lagos.
- Communication dedupe keys exist in `communication_logs`.
- Queue driver is database by default; provider adapters are disabled.

Cloudflare replacement:

- Cron Trigger → enqueue reminder/status jobs → Queue consumers.
- Consumer idempotency via unique job keys and D1 state checks.
- Long report/KYC operations → Workflow with retry-safe steps.
- No background job may approve, disburse, reverse or otherwise bypass maker-checker.

### 2.6 AI

Sandra currently uses deterministic intent matching and permission-scoped reads. Cloudflare Workers AI is an optional language layer only. Financial figures must remain deterministic and derived from the same calculator. AI must never have write access to loan approvals, payments, ledger, deposits, permissions or customer identity fields. Keep conversation scoping and action logs.

### 2.7 Android

Current Android sends cross-origin requests to the Laravel staging API with HttpOnly sessions, `SameSite=None` secure cookies, a CSRF token endpoint and a temporary Basic Auth gate. The Cloudflare target must expose a permanent HTTPS API origin and either:

- same-origin static web + API (simplest cookies/CSRF), or
- a documented cross-origin session/CSRF design with CORS and secure cookies.

No permanent API secret or Basic Auth credential may be embedded in a production APK. The current Android APK remains on Laravel staging until Workers staging passes the full matrix.

---

## 3. Functionality that cannot be migrated directly

1. **PostgreSQL row locks and interactive transactions.** D1 has no `SELECT ... FOR UPDATE` or long interactive transaction. Repayment/ledger posting needs a proven serialisation/atomic-batch design.
2. **Eloquent relations and query builder semantics.** Need explicit SQL/repositories; `ilike`, JSONB, partial indexes and some cascades differ.
3. **Laravel Sanctum middleware/session pipeline.** Need a Workers session store, cookie/CSRF implementation, password hashing and WebAuthn verification.
4. **Laravel `Hash::check` hashes.** Password hash compatibility must be verified; a migration may require rehash-on-login.
5. **Laravel scheduler and database queue.** Replace with Cron/Queues and idempotent consumers.
6. **Laravel local filesystem and streamed downloads.** R2 signed URLs and Worker streaming.
7. **Blade-free React assumptions.** The SPA is already portable; the static hosting and SPA fallback must be configured.
8. **PostgreSQL aggregate/report queries.** D1 performance for dashboards/trial balance must be tested; possibly precomputed read models.
9. **Database-backed cache/rate limits.** Cloudflare rate limiting + KV/D1/DO; choose per use case.
10. **Current temporary Cloudflare Quick Tunnel/Basic Auth.** Not a permanent architecture; do not carry embedded Basic Auth into production.
11. **PostgreSQL `now()`/timezone semantics.** Standardise UTC in Workers/D1 and display Africa/Lagos explicitly.
12. **Foreign-key/cascade assumptions.** Test D1 enforcement and explicit deletion policies.

---

## 4. Target Workers architecture

```
apps/
  web/                  existing React build → Workers Static Assets
  api/                  Worker entry + router
    modules/
      public/
      auth/ (sessions, 2fa, webauthn, csrf)
      customers/
      kyc/ (documents, review)
      lending/ (products, applications, loans)
      money/ (repayments, ledger, deposits)
      savings/
      notifications/
      support/
      reports/
      audit/
      ai/
      admin/
    services/           calculator, ledger, repayment, pricing, permissions
    repositories/       explicit D1 SQL, ownership predicates
    middleware/         session, CSRF, RBAC, rate limits, redaction
    contracts/          DTOs, zod schemas, error types
  workers/
    queues/             idempotent consumers
    workflows/          durable KYC/report/repair flows
    cron/               reminders, status refresh, reconciliation
  migrations/           D1 SQL migrations per environment
```

Design rules:

- Route handlers only validate, authorise, call services and map responses.
- Repositories own SQL; no SQL in UI/route code.
- All money is integer kobo; all rates are integer basis points or fixed-scale integers.
- Every financial write has an idempotency key and an explicit commit/rollback outcome.
- Every read applies customer ownership or staff permission in SQL.
- No route returns a raw database row with sensitive fields.
- All errors are typed and redacted.

---

## 5. Authentication/security design options

### Session model

Recommended: session record in D1/DO, opaque random session ID in an HttpOnly/Secure cookie, CSRF token bound to session, rotation on login, absolute/idle expiry, revocation on logout/password change.

### Password hashing

Options to prototype/validate: Web Crypto PBKDF2 with strong parameters, or Argon2 via a maintained WASM module. Existing Laravel bcrypt hashes require a rehash-on-login or controlled reset strategy; do not silently invalidate all customers.

### WebAuthn

Worker verification with RP ID and expected origin. Challenge records must be single-use, expiring, session-bound and not reusable across customer/staff portals. Android App Links/assetlinks must be verified on the permanent domain.

### CSRF/CORS

Same-origin static+API is preferred. If Android remains cross-origin, use explicit allowed origin, credentialed CORS, `SameSite=None; Secure`, CSRF token endpoint/header and no wildcard origins. Never enable cross-origin mode globally without need.

### Access/Turnstile

- Cloudflare Access is appropriate for internal/staging admin surfaces, not customer authentication.
- Turnstile on public contact, complaints, quote and AI endpoints.
- WAF + rate limiting for auth, AI, quote and document endpoints.

---

## 6. Financial invariants to preserve

1. Every monetary value is integer kobo in storage/calculation; no float.
2. Loan pricing snapshot is immutable after application submission.
3. Final-instalment residual must reconcile exactly to total repayment.
4. Payment idempotency key is unique; replay returns the original, never a second posting.
5. Ledger transaction debits equal credits; posted rows immutable; corrections use reversals.
6. Repayment allocation order (interest → insurance → annual charge → principal) is preserved unless product rules explicitly change.
7. Security deposit is a liability and excluded from revenue.
8. Maker-checker: assigned officer cannot approve their own application.
9. KYC must be verified before approval.
10. Live disbursement remains blocked by regulatory status + server-held compliance key.
11. Customer isolation is enforced in SQL, not only UI.
12. AI cannot execute financial or permission-changing actions.

---

## 7. Parity oracle

Laravel/PostgreSQL is the reference. The Workers implementation must be tested against identical fixtures for:

- Pricing: interest, insurance, annual charge, deposit, total, monthly and final instalment.
- Schedule rows: dates, components, totals, residual adjustment.
- Partial, full and early repayment.
- Reversal and recomputation.
- Ledger debit/credit equality and trial balance.
- Deposit held/refunded.
- Application approval, maker-checker and status transitions.
- RBAC permission matrix and customer ownership.
- Savings goal totals and contributions.
- KYC document review states and audit records.
- AI calculations/read scoping.

No dual-write. No production records. No parity claim without a generated reconciliation report.

---

## 8. Unresolved architectural decisions

1. D1 alone vs D1 + Durable Object serialisation vs managed PostgreSQL fallback (after Phase 2 evidence).
2. Password hash migration strategy.
3. Session store: D1 vs Durable Object.
4. WebAuthn library and RP ID/App Links ownership.
5. R2 malware-scanning integration.
6. Email/SMS/WhatsApp provider and paid-service approval.
7. Workers AI model, data residency and fallback.
8. Read-model/precomputation strategy for admin dashboards and reports.
9. Cloudflare Access scope for staff/staging.
10. Production cutover, rollback and data-export approval.

**No architecture decision above is approved by this audit except the official target direction.** D1 remains conditional; no irreversible choice has been made.
