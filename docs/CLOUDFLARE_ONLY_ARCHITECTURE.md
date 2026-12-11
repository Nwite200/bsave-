# Cloudflare-only architecture review

**Status:** Review only. No production, database, DNS or API routing changes were made.
**Date:** 11 December 2026
**Scope:** Budget Save website, staff portal, Android app, Laravel API, SQLite data, ALATPay collections, Wema payout simulator.

---

## 1. Executive summary

A fully Cloudflare-hosted Budget Save is **technically possible**, but it is a **backend rewrite**, not a lift-and-shift.

The current Laravel application cannot run on Cloudflare Workers:

- Workers do not run PHP.
- Cloudflare Containers can run a PHP image, but containers are stateless and have no durable local disk.
- D1 has no native PDO driver for Laravel.
- Hyperdrive requires an external PostgreSQL/MySQL database.
- Running PostgreSQL inside a container is not a durable Cloudflare-native database.

The only genuinely Cloudflare-native path is:

```text
Cloudflare Workers        API and business logic
Cloudflare D1             application data
Durable Objects           financial ledger and concurrency control
Cloudflare R2             KYC documents, statements, exports
Cloudflare Queues         notifications, reconciliation, webhooks
Cloudflare Cron           scheduled jobs
Cloudflare Access         staff/admin protection
```

**Recommendation:** approve a phased Workers + D1 + Durable Objects migration. Do not attempt a big-bang rewrite.

**Important interim decision:** the current Mac is the only Laravel host. If the Mac must be off before the rewrite is complete, the backend must temporarily run on a server (Render, Railway or a VPS). That is not the final Cloudflare-only state; it is a bridge.

---

## 2. Current architecture audit

### 2.1 Runtime and hosting

| Component | Current state |
|---|---|
| Public website | Cloudflare Worker `bsave`, static assets |
| Staff portal | Cloudflare Worker `bsave-portal`, static assets |
| API hostname | `api.budgetsavebank.com` Worker proxy |
| Laravel API | Mac, `php artisan serve`, behind named Cloudflare Tunnel |
| Tunnel origin | `origin.budgetsavebank.com` → `http://127.0.0.1:8000` |
| Database | SQLite file, 1.1 MB |
| Android app | Capacitor bundle, package `ng.budgets.app`, v2.9/code 43 |
| Staff protection | Laravel auth + Basic auth at origin; no Cloudflare Access |

### 2.2 Backend size

| Metric | Count |
|---|---|
| Routes | **214** |
| API routes | **208** |
| GET/HEAD | 100 each |
| POST | 94 |
| PUT | 14 |
| DELETE | 5 |
| PATCH | 1 |
| Controllers | **44** |
| Models | **61** |
| Services | **21** |
| Database tables | **74** |
| Automated tests | **79 passed, 480 assertions** |

### 2.3 Route groups

| Group | Routes |
|---|---|
| `/api/admin/*` | 86 |
| `/api/customer/*` | 85 |
| `/api/auth/*` | 18 |
| `/api/public/*` | 8 |
| `/api/ai/*` | 5 |
| `/api/notifications/*` | 3 |
| `/api/webhooks/*` | 1 |
| storage / sanctum / up / apk | 6 |

Largest controllers:

```text
SandboxBankingController       19
AuthController                 12
CustomerController             12
SavingsGoalController          11
CustomerLoanController         10
AdminDailySavingsController     9
AdminLoanController             8
PublicController                8
AdminApplicationController      7
PayoutController                7
```

### 2.4 Data volume and records

Current SQLite database: **1.1 MB**.

| Table | Rows |
|---|---:|
| users | 12 |
| customers | 7 |
| customer_kyc_records | 7 |
| customer_documents | 1 |
| loans | 3 |
| loan_schedules | 21 |
| loan_applications | 8 |
| savings_goals | 3 |
| savings_contributions | 7 |
| payment_records | 5 |
| bank_journal_entries | 42 |
| bank_journal_lines | 84 |
| ledger_transactions | 10 |
| sandbox_transactions | 38 |
| payout_requests | 3 |
| alatpay_wallets | 0 |
| alatpay_collections | 0 |
| vip_investments | 1 |
| audit_logs | 195 |

The database is demo-scale. It contains **demo/test financial records** and should not be presented as audited real-money history.

### 2.5 Financial architecture

Two ledger implementations exist:

1. `BankLedgerService` — sandbox banking, wallet, savings, VIP, payouts, ALATPay.
   - `bank_ledger_accounts`
   - `bank_journal_entries`
   - `bank_journal_lines`
   - `sandbox_transactions`
2. `LedgerService` — legacy lending ledger.
   - `ledger_accounts`
   - `ledger_transactions`
   - `ledger_entries`

There is overlap. A migration must choose one canonical ledger and retire or reconcile the other.

Current financial services:

```text
SandboxBankingService   wallet, deposits, transfers, bills, savings, repayments
BankLedgerService       balanced journal posting
VipInvestmentService    monthly returns and principal
AlatPayService          static-wallet collections
PayoutService           Wema payout reservations, settlement, release, reversal
LedgerService           legacy loan ledger
```

### 2.6 Authentication and identity

- Laravel session authentication with Sanctum stateful API middleware.
- CSRF via `/sanctum/csrf-cookie`.
- Password hashes: Laravel bcrypt.
- Two-factor authentication.
- WebAuthn/passkeys (`lbuchs/webauthn`).
- Transaction PIN.
- KYC: BVN/NIN last-4, HMAC fingerprints, documents/selfies.
- Staff permissions and roles.

**Migration risk:** Workers do not have native bcrypt/Argon2. Bcrypt verification is possible with a JS/WASM library, but login CPU cost and password-hash migration must be designed carefully.

### 2.7 Files and storage

- KYC documents and selfies stored on local disk (`storage/app`, ~1.5 MB).
- Statements/receipts are generated client-side (jsPDF/html2canvas in the frontend).
- No S3/R2 driver currently in production use.

### 2.8 Background work

Scheduled commands:

```text
reminders:dispatch          daily 08:00 Africa/Lagos
loans:refresh-statuses      daily 00:15
vip:payouts                 daily 06:10
alatpay:sync                every 5 minutes
```

No queue workers are currently required; the app uses synchronous execution and scheduled commands.

### 2.9 External integrations

- **ALATPay** — live static-wallet collections, webhook signature validation.
- **Wema Merchant Payout** — simulator live; real transfers gated pending official schema/approval.
- **AI assistant** — rules-based plus optional Ollama.
- **Voice** — optional Whisper/Piper endpoints.
- **Notifications** — database/log; external delivery is not fully configured.

### 2.10 API consumers

- Public website and staff portal use the same-origin `/api` Worker proxy.
- Android APK uses `https://api.budgetsavebank.com/api`.
- The frontend has many API calls; the exact 208-route contract must be preserved.

### 2.11 Current single points of failure

1. MacBook power/network/login.
2. Single Cloudflare Tunnel connector.
3. SQLite file on the Mac.
4. Local KYC document storage.
5. No Cloudflare Access on the portal.
6. No tested off-site database restore.

---

## 3. Cloudflare service mapping

| Budget Save capability | Cloudflare service | Notes |
|---|---|---|
| Website/portal/static assets | Workers + Assets | Already live |
| API routing | Workers | Preserve `api.budgetsavebank.com` |
| Application data | D1 | 10 GB/database, single writer |
| Financial ledger | Durable Objects (SQLite) | Serialized, transactional, 10 GB/object |
| Idempotency/locks | Durable Objects | Per-ledger/per-account coordination |
| KYC documents/statements | R2 | Signed URLs, versioning |
| Notifications/reconciliation | Queues | At-least-once; idempotent consumers |
| Scheduled jobs | Cron Triggers | 15-minute max wall time |
| Staff/admin access | Cloudflare Access | Email/IdP policy |
| Public bot protection | Turnstile/WAF | Contact/registration endpoints |
| AI assistant | Workers AI or external | Optional |
| Email/SMS | External provider | MailChannels/Resend/Termii |
| Secrets | Workers Secrets | Never in frontend/APK |
| Logs/audit | Workers Logs + D1/R2 audit tables | Logpush for retention |
| Backups | D1 Time Travel, DO PITR, R2 versioning | 30 days paid |

---

## 4. Laravel, Containers or Workers?

### 4.1 Cloudflare Containers

Cloudflare Containers are available on the Workers Paid plan and can run a Laravel image. However:

- Containers are **stateless** and have no durable local disk.
- Laravel needs a database. D1 has no PDO driver.
- Hyperdrive requires an **external** PostgreSQL/MySQL.
- Running PostgreSQL inside the container does not provide durable Cloudflare-native storage.
- The current account does not have Containers enabled; it requires the Workers Paid plan.

**Verdict:** Containers can remove the Mac only if an external database is accepted. That is not fully Cloudflare-only. Do not choose Containers as the primary path for the stated goal.

### 4.2 Workers rewrite

- 214 routes, 61 models, 74 tables, 21 services.
- Auth, WebAuthn, 2FA, KYC, ledger, loans, savings, bills, cards, Ajo, daily savings, VIP, payouts, ALATPay, AI.
- A rewrite is feasible but is a multi-month project.
- A big-bang rewrite would put financial integrity and existing users at risk.

**Verdict:** Workers is the correct Cloudflare-native target. Use a phased strangler migration.

---

## 5. D1 assessment for financial workloads

### 5.1 What D1 does well

- SQLite-compatible relational database.
- `batch()` runs statements in one SQLite transaction and commits/rolls back together.
- Strong consistency on the primary.
- Read replication with sessions.
- Time Travel point-in-time recovery (30 days paid).
- 10 GB per database; 1 TB per account on Workers Paid.
- Very low cost at Budget Save's current scale.

### 5.2 D1 limits that matter

| Limit | Impact |
|---|---|
| 10 GB per database | App data is fine; a long-lived ledger could eventually need sharding |
| Single-threaded per database | Writes are serialized; throughput = 1 / query duration |
| No `BEGIN`/`COMMIT`/`SAVEPOINT` in application SQL | Must use `batch()` for atomic multi-statement writes |
| No `SELECT ... FOR UPDATE` | Cannot lock a row across statements; must use conditional updates or DO |
| Conditional `UPDATE` matching 0 rows still succeeds | A batch can commit without the intended debit unless a constraint/trigger/check is used |
| 30-second query limit | Large migrations must be batched |
| 2 MB row/string limit | Fine for this app |
| 50 MB result limit | Fine for this app |
| 50-byte `LIKE`/`GLOB` pattern | Search queries need redesign |
| 100 columns per table | Fine |
| 1,000 queries per Worker invocation (paid) | Batch calls count as one; fine |
| Read replicas are eventually consistent | Financial reads must use `withSession('first-primary')` |

### 5.3 Can D1 run the ledger?

**Low-volume, carefully designed:** yes, with one atomic `batch()` per posting, unique idempotency keys, `CHECK`/trigger enforcement, and primary-session reads. But it is fragile:

- No interactive transaction.
- No row locks.
- Conditional update caveat.
- Single writer.
- Cross-table invariants depend on constraints/triggers.
- Reconciliation and reversal logic must be re-proven.

**High-integrity recommendation:** do **not** make D1 the sole ledger authority. Use a **Durable Object ledger** for postings and balances, and D1 for application/read-model data.

### 5.4 Durable Object ledger advantages

- Single-threaded per object: serialized postings.
- Transactional SQLite storage (`ctx.storage.sql` + `transactionSync`).
- Strong consistency.
- 10 GB per object.
- Soft limit ~1,000 requests/second per object.
- 30-day point-in-time recovery.
- Export to `.sqlite`.
- Alarms for scheduled reconciliation.

For Budget Save, one NGN ledger DO (or one per product/tenant with a settlement DO) is enough for current volume.

---

## 6. Recommended Cloudflare-native design

### 6.1 Data split

| Data | Store |
|---|---|
| Users, customers, KYC metadata, loans, applications, products, settings | D1 |
| Ledger accounts, journal entries, lines, balances, holds, idempotency | Ledger Durable Object |
| KYC documents, statements, exports | R2 |
| Sessions/rate limits | D1 or a session DO |
| Audit events | D1 append-only + R2 archive |
| Notifications/outbox | D1 + Queues |

### 6.2 Ledger Durable Object

```text
LedgerDO (NGN)
  accounts
  journal_entries        append-only
  journal_lines          append-only
  account_balances       derived/current
  holds                  reserved funds
  idempotency_keys       unique request keys
  payout_state
  reconciliation_runs
```

Rules:

- Every posting is balanced: sum(debits) = sum(credits).
- Journal entries and lines are append-only; no update/delete.
- Corrections are new reversal entries.
- Unique idempotency key per client request.
- Account row locks are implicit in the single-threaded DO.
- Negative balances prevented by checks.
- Every mutation writes an audit event.
- Payout reservations, settlement, release and reversal are state transitions in the same DO.
- A daily trial balance and reconciliation alarm run inside the DO.

### 6.3 D1 and the ledger

D1 stores the customer/loan/application records and a **read model** of balances for dashboards.

Cross-store updates use an outbox:

```text
Worker request
  → Ledger DO (authoritative posting)
  → Queue event
  → D1 read model / notification / audit
```

If the D1 update fails, the Queue retries; the ledger remains correct.

Do not dual-write independently to D1 and the ledger without an outbox/reconciliation.

### 6.4 API contract

Keep the existing paths and response envelopes. A Worker router maps:

```text
/api/auth/*          → Auth Worker
/api/customer/*      → Customer Worker
/api/admin/*         → Admin Worker (Access protected)
/api/public/*        → Public Worker
/api/webhooks/*      → Webhook Worker
```

During migration, route groups can fall back to Laravel. After parity, Laravel is removed.

### 6.5 Auth

- Verify existing bcrypt hashes in a Worker-compatible library/WASM.
- Rehash to a Worker-native algorithm on successful login.
- Preserve WebAuthn credentials and 2FA.
- Sessions in D1/DO; CSRF double-submit; rate limiting via DO.
- Cloudflare Access in front of `/admin` and the portal.

### 6.6 Files

- R2 for KYC documents/selfies/statements.
- Signed URLs; no public buckets.
- Virus scanning via Queue + scanner.
- Image processing via Cloudflare Images or a WASM pipeline.

### 6.7 Background work

- Queues for notifications, ALATPay sync, payout reconciliation, KYC processing.
- Cron for reminders, loan statuses, VIP payouts, daily trial balance.
- Consumers must be idempotent; use a DLQ.

---

## 7. Database migration plan

### 7.1 Principles

- No destructive migration.
- Do not migrate demo transactions as genuine financial history.
- Preserve customer records and legitimate histories.
- Preserve IDs and references where possible.
- Keep the Laravel database untouched until cutover.

### 7.2 Steps

1. **Freeze schema** and export a read-only snapshot.
2. **Classify data**:
   - `demo` / `simulation` / `test`
   - real customer records
   - legitimate financial history
3. **Add environment tags** (`environment`, `is_demo`) before migration.
4. **Map 74 tables** to D1 tables; document every column and constraint.
5. **Load D1** in dependency order; validate row counts and checksums.
6. **Load ledger** into the Ledger DO; replay only legitimate entries.
7. **Move documents** to R2; verify hashes.
8. **Dual-run** Laravel and Workers in shadow mode; compare balances and trial balance.
9. **Cut over** route groups behind feature flags.
10. **Keep Laravel read-only** as a rollback source.
11. **Archive** the old database and exports.

### 7.3 Demo data

The current SQLite database contains demo/test records. They must be tagged and kept in a separate demo tenant/ledger, not presented as real money. A fresh D1 seed may be safer than importing demo transactions into the production ledger.

---

## 8. Financial integrity test plan

### 8.1 Ledger invariants

- Every journal entry balances to zero.
- Debits and credits are integers in minor units (kobo), never floats.
- No negative wallet/ledger balances.
- Journal entries/lines are immutable.
- Reversals are new entries, not edits.
- Trial balance matches account balances.
- Every transaction has an audit event.

### 8.2 Concurrency and idempotency

- Duplicate client request returns the same result.
- Concurrent withdrawals cannot overdraw.
- Concurrent transfers cannot double-spend.
- Payout timeout stays reserved.
- Reconcile success/failure/reversal is idempotent.
- Queue retries do not duplicate postings.
- Webhook replay does not duplicate credits.

### 8.3 Fault injection

- DO eviction/restart mid-posting.
- D1 failure after ledger commit.
- Queue delay/DLQ.
- Provider timeout/5xx/ambiguous response.
- Network partition during payout.
- R2 upload failure.

### 8.4 Reconciliation

- Daily ledger vs D1 read model.
- Ledger vs ALATPay collection history.
- Ledger vs Wema payout status.
- Ledger vs settlement reports.
- Trial balance vs bank/cash accounts.

### 8.5 Security tests

- Access bypass attempts.
- Session fixation/CSRF.
- WebAuthn replay.
- Rate-limit abuse.
- IDOR on customer/admin routes.
- Secret leakage.
- PII access audit.

### 8.6 Load tests

- 10x current peak on login, dashboard, transfer, payout.
- DO single-object throughput.
- D1 write contention.
- Queue backlog.

---

## 9. Migration phases and estimate

Assumes a team of 2–3 engineers; a solo engineer will take longer.

| Phase | Scope | Estimate |
|---|---|---:|
| 0 | Freeze schema, contract inventory, ledger spec, DO prototype | 2–3 weeks |
| 1 | Worker router, auth/session, public/read endpoints, D1 schema | 4–6 weeks |
| 2 | Ledger DO, idempotency, shadow mode, reconciliation | 4–6 weeks |
| 3 | Customers/KYC, loans, applications, repayments, savings | 6–8 weeks |
| 4 | Bills, cards, Ajo, daily savings, VIP | 6–8 weeks |
| 5 | ALATPay, Wema payouts, notifications, AI | 4–6 weeks |
| 6 | Cutover, DR drills, decommission | 2–3 weeks |

**Total:** roughly **6–9 months** with a team; longer solo.

---

## 10. Cost estimate

At current demo scale (thousands of requests/day, 1.1 MB data):

| Service | Estimated monthly |
|---|---:|
| Workers Paid base | $5 |
| D1 | < $1 (well within included reads/writes) |
| Durable Objects | $0–$5 (low request/duration) |
| R2 | $0 (under 10 GB free) |
| Queues | < $1 |
| Cloudflare Access | $0 up to 50 users |
| Workers AI / email / SMS | usage-based |
| **Total** | **~$5–$15/month** |

Development cost dominates. At higher volume, D1/DO/Workers usage scales; budget for 10–50x before launch.

Containers, if used, add Workers Paid plus container vCPU/memory/disk/egress. They do not remove the database requirement.

---

## 11. Security and disaster recovery

### 11.1 Security

- Cloudflare Access for portal/admin; service tokens for internal calls.
- WAF, rate limiting, Turnstile on public forms.
- Secrets in Workers Secrets; never in frontend/APK.
- Least-privilege API tokens.
- PII encryption/tokenization; BVN/NIN never stored in plaintext.
- Audit every admin/financial action.
- Signed R2 URLs; bucket private.
- Logpush to immutable storage.
- Dependency and container scanning.
- NDPR/privacy compliance; PCI scope minimized by ALATPay hosted collection.

### 11.2 Disaster recovery

| Asset | Backup | RPO/RTO target |
|---|---|---|
| D1 | Time Travel 30 days + daily export to R2 | RPO 5 min / RTO 1 hour |
| Ledger DO | PITR 30 days + daily export to R2 | RPO 5 min / RTO 1 hour |
| R2 documents | Versioning + cross-region copy | RPO 24 h / RTO 4 h |
| Audit logs | R2 archive / Logpush | RPO 1 h |
| Config/secrets | Encrypted offline escrow | RTO 1 h |

Run restore drills before launch. A backup that has never been restored is not a backup.

---

## 12. Technical limitations and risks

1. **D1 is single-threaded per database.** Writes are serialized; throughput is tied to query duration.
2. **D1 has no interactive transactions or row locks.** `batch()` is atomic, but conditional updates need constraints/triggers or a DO.
3. **D1 read replicas are eventually consistent.** Financial reads must use primary sessions.
4. **Durable Objects are single-threaded per object.** A global ledger DO is a throughput ceiling (~1,000 req/s soft). Sharding adds cross-object complexity.
5. **DO storage is 10 GB per object.** Plan archival/sharding.
6. **Workers have CPU limits.** Bcrypt, PDFs, image processing and large reports need careful design.
7. **No Cloudflare-native PostgreSQL.** Hyperdrive requires an external database.
8. **Containers are stateless.** They do not solve durable Laravel storage.
9. **Queues are at-least-once.** Every consumer must be idempotent.
10. **Cron has a 15-minute wall-time limit.** Long jobs must use Queues/Workflows.
11. **Vendor lock-in.** D1/DO/R2 APIs are Cloudflare-specific; a future exit needs exports and adapters.
12. **Migration risk is high.** 214 routes, 74 tables, auth/WebAuthn, two ledgers and live integrations.
13. **Regulatory risk.** Cloudflare is infrastructure, not a bank. ALATPay/Wema approvals, licensing and safeguarding rules still apply.

---

## 13. Recommendation

**Approve a phased Cloudflare-native rewrite:**

```text
Workers + D1 (application) + Ledger Durable Object + R2 + Queues + Cron + Access
```

Do **not**:

- big-bang rewrite,
- run the ledger only in D1 without constraints/DO,
- use Containers as the final database solution,
- migrate demo transactions as real financial history,
- enable live Wema payouts before official schema and approval.

**Interim:** if the Mac must be off before the rewrite, run Laravel on a temporary server (Render/Railway/VPS) with PostgreSQL, then migrate to Workers. The Mac is not a production host.

**First approval gate:** approve the architecture and the interim hosting decision. Then the first deliverable is Phase 0: frozen schema, API contract inventory, ledger DO prototype and data classification — still without touching production.

---

## 14. Open decisions

1. Approve Workers + D1 + DO as the target, or require Containers + external Postgres?
2. Interim host while the rewrite runs: Render, Railway, or VPS?
3. Preserve current demo data or start with a clean seeded environment?
4. One global NGN ledger DO, or per-product ledger DOs with a settlement DO?
5. Which modules are Phase 1 (public/read-only) vs Phase 2 (ledger)?
6. Who owns Wema/ALATPay production approvals and regulatory sign-off?
