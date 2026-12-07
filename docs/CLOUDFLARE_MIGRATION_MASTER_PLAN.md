# Budget S — Cloudflare-Native Migration Master Plan

**Status:** Phase 0 complete. Phase 1 staging health skeleton deployed; a staging auth slice exists. Financial API, R2, Queues and production are not started.

> **Product-direction update (2026-12-07):** Budget S is being expanded from a lending platform into a digital banking platform through a licensed partner. The banking product, partner requirements, architecture, D1 banking test plan, migration plan, operations model and regulatory dependencies are in **[banking/README.md](banking/README.md)**. That pack must be reviewed before any banking implementation. This migration plan remains the infrastructure and parity track.
**Decision:** Budget S will move to Cloudflare Workers, Workers Static Assets, D1 (subject to the mandatory financial-integrity gate), R2, Queues, Workflows, Cron Triggers, Durable Objects where justified, and Cloudflare security services.
**Reference implementation:** Laravel 12 + PostgreSQL 16 remains the source of truth until parity verification is complete.
**No production deployment, DNS change, data migration or paid resource has been performed.**

---

## 1. Guardrails

1. Laravel and PostgreSQL remain intact and runnable throughout migration.
2. No destructive schema or data migration is performed in this phase.
3. No real customer or financial records are copied or migrated.
4. No dual-write financial processing.
5. D1 is a candidate, not an approved financial datastore. The Phase 2 integrity gate must pass first.
6. No production DNS, Cloudflare resources or paid services are created without explicit approval.
7. The existing Android QA APK and Laravel staging endpoint remain functional until a Workers staging API has passed verification.
8. Every phase has a reviewable deliverable and an approval gate.
9. Untested functionality is never marked complete.
10. No banking feature is implemented before the [banking planning pack](banking/README.md) is reviewed and a licensed partner is selected.
11. No simulated bank account, balance, deposit, transfer or withdrawal is created in any customer-facing environment.

---

## 2. Repository baseline and protection

| Item | Recorded value |
| --- | --- |
| Repository | `/Users/a/bsave-` |
| Default branch | `main` |
| Migration branch created | `cloudflare-native-migration` |
| Last verified QA milestone | `d61d0a9` |
| Post-baseline Android hardening | `39a4eba` — release signing guard, R8 `qaRelease`, `FLAG_SECURE`, versionCode 24 |
| Working tree before Phase 0 work | Clean after the release-hardening commit |
| Android package | `ng.budgets.app` |
| Android versionCode | 24 (`versionName "1.0"`) |
| Backend | Laravel 12, PHP 8.5, PostgreSQL 16 |
| Frontend | React 19, TypeScript, Vite, Tailwind v4 |
| Android shell | Capacitor 8, bundled assets |
| Backend tests | **27 passed, 129 assertions** |
| Frontend production build | Passing |
| Same-origin mobile QA | Passing, 0 failures |
| R8/minified `qaRelease` | Built; login, dashboard and AI verified on Android 36 emulator |
| Physical-device QA | **Not performed — no phone connected** |
| Current staging | Temporary Cloudflare Quick Tunnel + Laravel, separate `budget_s_staging` database |
| Cloudflare staging skeleton | `https://budget-s-api-staging.blisslegacyfiles.workers.dev` |
| Cloudflare static frontend preview | `https://bsave.easterntechexpo.workers.dev` (temporary `/api` bridge to Laravel; Workers API pending) |

The migration branch was created from `39a4eba`. The `d61d0a9` milestone and its working Android QA app are preserved.

---

## 3. Existing system inventory

### 3.1 Runtime shape

- React SPA calls a Laravel JSON API at `/api`.
- Sanctum session cookies, CSRF, separate staff/customer portals.
- PostgreSQL stores identity, lending, accounting, KYC, support, savings-planning and AI data.
- Local private document storage; optional S3 adapter.
- Database queue/cache by default; Redis-ready.
- Laravel scheduler runs reminders and loan-status refresh.
- Sandra AI is rules-first with optional self-hosted Ollama and browser voice.
- Android bundles the React app and currently targets the Laravel staging API.

### 3.2 API surface

`php artisan route:list` reports **135 routes**. Main groups:

| Area | Approx. routes | Auth |
| --- | ---: | --- |
| Public config, products, FAQs, quote, contact, complaint | 11 | Public; throttled |
| Auth, 2FA, WebAuthn, email/phone verification | 20 | Mixed public/session |
| Customer dashboard, profile, KYC, documents, applications, loans, payments, savings, complaints, notifications | 35 | Sanctum + customer middleware |
| Admin dashboard, customers, KYC, applications, loans, payments, collections, deposits, insurance, products, reports, communications, leads, support, staff, audit, settings | 60+ | Sanctum + admin + granular permission |
| AI greeting/chat/history/voice | 5 | Public/customer/admin + throttles |
| CSRF token endpoint | 1 | Staging mobile flag |

### 3.3 Database

- **52 PostgreSQL tables**, **69 foreign keys**, **37 unique constraints**.
- Key financial tables: `loans`, `loan_applications`, `loan_schedules`, `payment_records`, `repayment_allocations`, `loan_transactions`, `ledger_accounts`, `ledger_transactions`, `ledger_entries`, `security_deposits`, `insurance_records`.
- Money is `numeric(15,2)`; rates are `numeric(6,4)`.
- Financial writes use PostgreSQL transactions, `lockForUpdate`, unique idempotency keys and immutable posted records.
- Existing schema is documented in `docs/DATABASE_SCHEMA.md`.

### 3.4 Authentication and authorisation

- Sanctum SPA session cookies + CSRF; separate staff login endpoint.
- 2FA challenge tokens, hashed and attempt-limited.
- WebAuthn credentials: public key, credential ID, counter, AAGUID, transports.
- RBAC: 7 roles, 32 granular permissions; super admin wildcard.
- Customer ownership enforced by middleware and query scoping.
- Maker-checker: assigned officer cannot approve their own application.
- Live lending blocked unless regulatory status + server-held `COMPLIANCE_GATE_KEY`.

### 3.5 Financial rules

- **Pricing:** monthly interest 6%, insurance 5% one-off, annual charge 5% prorated by months, refundable security deposit 10%.
- **Schedule:** component amounts divided across instalments with a residual adjustment on the final instalment so totals reconcile.
- **Example:** ₦100,000 / 6 months → interest ₦36,000; insurance ₦5,000; annual charge ₦2,500; total ₦143,500; deposit ₦10,000; monthly ₦23,916.67; final ₦23,916.65.
- **Repayment allocation order:** interest → insurance → annual charge → principal; oldest due schedule first.
- **Idempotency:** unique payment idempotency key; replay returns the original record.
- **Reversal:** posted payment marked reversed; compensating ledger transaction; schedules and loan balances recomputed.
- **Security deposit:** separate liability account, excluded from revenue; refund through ledger.
- **Ledger:** balanced journal, unique idempotency key, immutable posted transaction, reversal link.

### 3.6 KYC and storage

- Files stored on Laravel `local` disk under `storage/app/private/customer-documents/{customer}`.
- Accepted MIME types: JPG/JPEG/PNG/PDF; max 5 MB.
- Owner check on customer download; permission check on admin download.
- Audit log on upload/download/review.
- Raw BVN/NIN not stored; only last-4 and hashes. No public document URLs.

### 3.7 Background work

- `reminders:dispatch` daily at 08:00 Africa/Lagos.
- `loans:refresh-statuses` daily at 00:15 Africa/Lagos.
- Communication logs use dedupe keys; external providers remain disabled/log-only.
- Queue driver is database by default; no production worker topology yet.

### 3.8 AI

- Rules/intent engine, deterministic financial tools, permission-scoped queries.
- Public/customer/admin greeting context; consented lead capture.
- Sensitive-action refusal logged in `ai_action_logs`.
- Optional Ollama; optional Whisper/Piper; browser voice fallback.
- AI cannot approve, disburse, transfer, deduct, refund or change permissions.

### 3.9 Android

- Capacitor 8, bundled React assets, `https://localhost` local origin.
- Current API base configurable at build time with `VITE_API_BASE_URL`.
- Cross-origin staging uses HTTPS, credentialed CORS, `SameSite=None` secure cookies and a CSRF-token endpoint.
- Current staging APK depends on a temporary Cloudflare Quick Tunnel and a Laravel host; it must remain functional until Workers staging passes.
- App Links, release signing and permanent API domain are not yet production-configured.

---

## 4. Component-by-component migration matrix

| Existing component | Current implementation | Cloudflare target | Migration risk / gate | Phase |
| --- | --- | --- | --- | --- |
| React SPA | Vite build; Nginx/Laravel or Vite dev server | Workers Static Assets | SPA fallback/routing; env API base; no redesign | 7 |
| Public API | Laravel `PublicController` | Worker `public` module | Rate limits, Turnstile, quote parity | 3 |
| Auth/password | Laravel hashing, Sanctum | Worker auth module, password hash, sessions | Password-hash compatibility; session design | 3 |
| 2FA | Laravel challenge table/codes | D1 challenge table + Queue/email | Expiry/attempt semantics; no code leakage | 3 |
| WebAuthn | Laravel WebAuthn controller | Worker WebAuthn verifier + D1 credentials | Challenge/nonce storage; RP ID/App Links | 3 |
| Sessions/CSRF | Sanctum cookies, XSRF token | Worker session table/DO + HttpOnly cookie + CSRF | No framework session middleware; concurrency | 2/3 |
| RBAC | Eloquent roles/permissions | D1 roles/permissions + worker guards | Preserve exact permission slugs | 3/4 |
| Customers | Eloquent `Customer` | D1 `customers` + repository/service | Ownership predicates; soft delete semantics | 4 |
| Addresses/businesses/guarantors | Eloquent relations | D1 tables + services | FK/consent and verification states | 4 |
| KYC records | Eloquent + last-4/hash | D1 KYC tables + R2 documents | Privacy; document review transition | 4/5 |
| Documents | Laravel local disk | Private R2 bucket | Presigned upload/download; malware scan | 5 |
| Loan products | `loan_products` | D1 `loan_products` | Pricing snapshot immutability | 4 |
| Loan calculator | `LoanCalculator` BCMath | TypeScript integer-kobo service | Exact parity and rounding | 2/3 |
| Applications | `LoanApplicationService` | Worker service + D1 | Status transitions; maker-checker | 3/4 |
| Approvals | `loan_approvals` | D1 approvals | Independent approver invariant | 3/4 |
| Loans | `loans` + schedules | D1 loans/schedules | State machine; immutability | 4 |
| Repayments | `RepaymentService`, DB transaction/locks | Worker service + D1 batch/DO | **Highest risk: no row locks/interactive txn** | 2/3 |
| Payment idempotency | Unique key + lock | D1 unique + guarded insert/DO | Retry must not double-post | 2/3 |
| Reversals | Compensating records | D1 batch + ledger reversal | No mutation of original posted rows | 2/3 |
| Ledger | `LedgerService`, double entry | D1 ledger tables + DO/batch | Atomic balanced posting; concurrency | 2/3 |
| Security deposits | Separate records/liability | D1 + ledger | Exclude from revenue; refund state | 4 |
| Insurance | `insurance_records` | D1 records | Provider fields remain disabled | 4 |
| Savings & Goals | Planning records | D1 goals/contributions | Explicit non-deposit semantics | 4 |
| Notifications | DB in-app + logs | D1 + Queues + email adapter | Idempotent delivery; no false “sent” | 6 |
| Reminders | Laravel scheduler/service | Cron Trigger + Queue | Dedupe keys and send window | 6 |
| Communications | Log-only adapters | Queues + provider adapters | No paid provider without approval | 6 |
| Reports/exports | Laravel aggregate + CSV | Worker queries + R2 | Performance and streaming | 3/5 |
| Audit logs | DB append-only | D1 append-only + log export | Immutability; PII redaction | 3/4 |
| AI/Sandra | Rules + tool queries; optional Ollama | Worker rules + D1 reads + Workers AI optional | No financial actions; privacy | 3/6 |
| AI leads | `leads` | D1 leads | Consent/source/conversation isolation | 4 |
| Public contact/complaints | Laravel | Workers + D1 + Turnstile | Spam/rate limits | 3 |
| Scheduler | Laravel console | Cron Triggers | Timezone/idempotency | 6 |
| Queue/retry | Database queue | Queues + DLQ | Consumer idempotency | 6 |
| Long workflows | Synchronous Laravel | Workflows | Durable steps; no partial financial state | 6 |
| Coordination | DB locks | Durable Objects (only where justified) | Must prove necessity and cost | 2/6 |
| Secrets | Laravel `.env`/`COMPLIANCE_GATE_KEY` | Wrangler secrets | Never in frontend/APK | 1/7 |
| Android API | Laravel staging Quick Tunnel | Workers HTTPS API | Keep old APK until parity; no embedded permanent secrets | 8 |
| Android App Links | `budgets.ng` placeholder | Production Cloudflare domain + assetlinks | DNS/cert/host approval | 8 |
| WAF/Turnstile/Access | Laravel/headers only | Cloudflare WAF/Turnstile/Access | Access is not customer auth | 7 |
| Observability | Laravel logs | Workers Logs/analytics/alerting | PII redaction; cost | 10 |

---

## 5. Target Cloudflare architecture

```
Android / Browser
      │ HTTPS, HttpOnly session, CSRF, WAF/Turnstile
      ▼
Cloudflare Workers Static Assets + Workers API
      │
      ├── D1 (financial candidate) ── Durable Object ledger/coordination (only if gate requires)
      ├── R2 private KYC/document buckets ── presigned URLs
      ├── Queues (notifications, reminders, reports, KYC jobs)
      ├── Workflows (multi-step KYC/report/repair operations)
      ├── Cron Triggers (reminders, status refresh, reconciliation)
      └── Workers AI (optional, non-financial inference)
```

### D1 status

**Not approved.** D1 must pass the Phase 2 integrity prototype before any application module is ported. The proposed design uses integer kobo and a documented rounding policy. JavaScript floating point is prohibited for money.

### Durable Objects

**Not adopted in Phase 3.** [ADR-001](ADR-001-D1-COORDINATION.md) records the
decision to use D1 with operation-token guards first and keep Durable Objects as
a measured fallback. Revisit only if conflict rate, Worker-side p95 latency or a
cross-loan invariant crosses the documented thresholds.

Candidate uses, only after evidence:

- A per-loan or per-ledger coordinator to serialise repayment posting where D1 batch semantics are insufficient.
- Idempotency/coordination for concurrent repayment callbacks.
- Short-lived session coordination if D1 sessions prove inadequate.

Do not introduce DOs for ordinary CRUD.

### R2

- Private buckets per environment.
- Worker-signed short-lived upload/download URLs.
- Validate type/size; malware scanning strategy required before production.
- No public object URLs; audit every access.

### Queues/Workflows/Cron

- Every consumer idempotent.
- No financial actions bypass approvals or permission checks.
- Workflow steps must be retry-safe and must not leave partial postings.
- Cron jobs use explicit Africa/Lagos timezone and idempotent date keys.

### Security

- Cloudflare WAF, DDoS, TLS, rate limiting, Turnstile on public forms/AI.
- Access may protect internal staging/admin surfaces, but is not customer authentication.
- Application-level session, RBAC, ownership and CSRF remain mandatory.
- Wrangler secrets; no permanent secrets in APK or frontend.
- Audit logs and error logs redact BVN/NIN, passwords, tokens and full contact data.

---

## 6. Environment and infrastructure plan

| Environment | Workers | D1 | R2 | Queues/Workflows | API origin | Data |
| --- | --- | --- | --- | --- | --- | --- |
| Development | `dev` env | `budget-s-dev` | `budget-s-dev-docs` | dev queues/workflows | `dev-api.<domain>` | synthetic fixtures |
| Staging | `staging` env | `budget-s-staging` | `budget-s-staging-docs` | staging queues/workflows | `staging-api.<domain>` | controlled fixtures |
| Production | `production` env | `budget-s-production` | `budget-s-production-docs` | production queues/workflows | `api.<domain>` | real data only after approval |

Rule: separate Cloudflare resources, secrets and URLs. No production resource creation, DNS change or data copy in Phase 0/1 without explicit approval.

Infrastructure as code will use Wrangler configuration per environment and generated binding types. The exact Cloudflare account/domain/plan is not yet confirmed; no domain or paid service has been purchased.

---

## 7. Phase plan and approval gates

### Phase 0 — Repository and system protection (complete)

- Branch created.
- Release-hardening work preserved as `39a4eba`.
- Baseline tests recorded.
- Schema/API/auth/pricing/ledger/Android inventory recorded.
- This master plan created.
- **Approval gate:** review this plan before any Cloudflare resource creation.

### Phase 1 — Cloudflare infrastructure and skeleton (staging health skeleton deployed)

- `workers/api` Workers project created with Wrangler environment config for dev/staging/production.
- TypeScript strict mode, generated Workers types, and Vitest tests added.
- **Staging deployment:** `https://budget-s-api-staging.blisslegacyfiles.workers.dev`
- Endpoints: `/health`, `/api/health`, `/api/migration/status`; all financial paths return 404.
- The status endpoint explicitly reports `d1Approved: false` and `production.deployed: false`.
- Static frontend + temporary API bridge deployed at `https://bsave.easterntechexpo.workers.dev`; login and dashboard verified. This bridge is documented in `CLOUDFLARE_EDGE_BRIDGE.md` and is not the Workers financial API.
- Health and migration-status responses verified through Cloudflare edge IP `104.16.230.132`; the local network blocked the resolver's `188.114.96.2` anycast address. A phone/custom route should be used if the `workers.dev` host is unreachable.
- No D1, R2, Queue, Workflow, Durable Object, DNS or production resource created yet.
- **Gate:** architecture/environment review before the D1 financial prototype.

### Phase 2 — D1 financial integrity prototype (mandatory)

Implement a standalone prototype and tests for atomic batches, double-entry posting, concurrent repayments, idempotency, unique references, partial/full/early repayment, reversals, guarded conditional transitions, FK/check constraints, rollback, backup/restore, consistency and realistic load. Produce `docs/D1_FINANCIAL_INTEGRITY_REPORT.md`. If any critical test fails, stop and propose alternatives; do not silently substitute another database.

### Phase 3 — Workers API

Modules for auth/sessions/RBAC, customers, KYC, products, applications/approvals, loans, repayments, ledger, deposits, savings, notifications, reports, audit, AI. Server-side validation and ownership.

### Phase 4 — Data model and migrations

D1 SQL migrations, integer kobo, constraints, indexes, immutable financial rows, status transitions, PostgreSQL mapping.

### Phase 5 — R2 storage

Private KYC/upload buckets, signed access, validation, malware strategy, audit.

### Phase 6 — Queues, Workflows and Cron

Idempotent notifications/reminders/reports/KYC jobs, durable workflows, scheduled maintenance.

### Phase 7 — Frontend

Existing React design and functionality on Workers Static Assets; same-origin API; dev/staging/prod environments.

### Phase 8 — Android

New Cloudflare staging endpoint after API verification. Test login, sessions, CSRF, dashboard, loans, repayments, KYC, savings, AI, biometrics, deep links, offline and back navigation. Keep the Laravel-backed APK until parity.

### Phase 9 — Laravel parity verification

Controlled fixtures; equivalent results for calculations, schedules, final rounding, partial/full/early repayment, deposits, reversals, ledger, permissions, KYC, savings and isolation. No dual-write.

### Phase 10 — Security and production readiness

OWASP API review, authz/ownership tests, financial integrity, session security, backup restore, incident response, load test and Cloudflare configuration review.

### Phase 11 — Cost and operations

Workers, D1, R2, Queues, Workflows, DO, Workers AI, logs, WAF/Turnstile/Access; free-plan limits and overage alerts. No paid plan purchase without approval.

---

## 8. D1 decision criteria (mandatory)

D1 must demonstrate, with evidence:

1. Atomic multi-statement batches with rollback on any failed statement.
2. Balanced double-entry posting with no partial commit.
3. Concurrent repayment attempts serialised or safely rejected, never double-posted.
4. Idempotency keys and unique references enforced under concurrency.
5. Guarded conditional updates checked explicitly (zero-row update must abort the operation).
6. Partial, full and early repayment arithmetic exactly matches Laravel.
7. Reversal produces a compensating post and leaves the original immutable.
8. Foreign keys, check constraints and explicit status transitions hold.
9. Migration rollback and forward migration work.
10. Backup/restore and consistency checks restore the exact ledger state.
11. Realistic concurrent load meets an agreed latency/error budget.
12. Integer-kobo arithmetic and rounding policy match Laravel cent-for-cent.

If D1 cannot meet a requirement, stop and present options:

- D1 + Durable Object coordination for the affected financial path.
- A Cloudflare-compatible managed PostgreSQL (requires explicit approval; not a silent substitution).
- A different Cloudflare-native design.

No production data is used for these tests.

---

## 9. Security and secrets plan

- Wrangler secrets per environment; never in source, frontend bundle or APK.
- Temporary staging Basic Auth is not a production mechanism.
- No permanent API secrets in Android.
- Session cookies: HttpOnly/Secure/SameSite appropriate to origin; CSRF token endpoint/header.
- WebAuthn RP ID and App Links configured only on the permanent domain.
- WAF, rate limiting and Turnstile on public/contact/lead/AI routes.
- Audit logs append-only; redact BVN/NIN, passwords, OTPs and authorization headers.
- R2 private, signed URLs, no public KYC.
- Customer isolation and maker-checker enforced in Workers, not merely UI.
- AI remains non-authorising and cannot execute financial actions.
- Error responses never reveal stack traces, SQL, secrets or other customers' data.

---

## 10. Cost/operations plan

To be completed in Phase 11 with actual usage assumptions. Cost lines: Workers requests/CPU, D1 storage/rows/read/write, R2 storage/operations/egress, Queues operations, Workflows steps, Durable Object duration/storage, Workers AI tokens, Logpush/analytics, WAF/Turnstile/Access. Free-plan restrictions and overage behavior must be documented before staging load tests. No paid plan will be purchased without approval.

---

## 11. Open questions / approvals needed

1. Cloudflare account, permanent domain and approved plan.
2. D1 vs D1 + Durable Objects vs managed PostgreSQL fallback, after the Phase 2 evidence.
3. Authentication library choices for password hashing, WebAuthn and sessions in Workers.
4. R2 malware-scanning approach and provider.
5. Email/SMS/WhatsApp provider choice and whether any paid service is allowed.
6. Workers AI provider/model and data-residency decision.
7. Android permanent API domain and App Links ownership.
8. Production data migration approval and cutover/rollback plan.
9. Load/availability targets and RPO/RTO.
10. Whether the staff admin is protected by Cloudflare Access in staging/production.

---

## 12. Phase 0 conclusion

The existing Laravel/PostgreSQL system is preserved, tested and documented. The migration branch exists, the Android QA app remains functional, and no Cloudflare resource or data migration has been created.

**Next action:** review and approve this Phase 0 plan. Only then start Phase 1 (dev-only Workers skeleton, Wrangler environment configuration and generated binding types), followed by the mandatory D1 integrity prototype before any financial module migration.
