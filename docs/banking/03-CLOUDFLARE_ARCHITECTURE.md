# Budget S — Cloudflare-Native Banking Architecture

**Version:** 1.0 draft for review
**Status:** Target architecture. Current deployment is partial.
**Related:** `../CLOUDFLARE_MIGRATION_MASTER_PLAN.md`, `../ADR-001-D1-COORDINATION.md`, `../D1_FINANCIAL_INTEGRITY_REPORT.md`

---

## 1. Current state

| Surface | State |
| --- | --- |
| React frontend | Built; deployed as Workers Static Assets |
| Workers API | Health endpoint and a staging auth slice only |
| Financial API | **Not migrated**; still Laravel/PostgreSQL |
| D1 | Dev auth database; financial D1 gate passed technically, production approval withheld |
| R2 | Not created |
| Queues / Workflows / Cron | Not created |
| Durable Objects | Not adopted; documented fallback |
| Android | QA APK points at temporary Laravel tunnel; not yet a permanent Cloudflare API |
| Production | Untouched |

## 2. Architecture principles

1. **Partner ledger is authoritative** for funds and executed transactions.
2. **Budget S is the experience, control and reconciliation layer.**
3. **One API contract** serves web, Android and future clients.
4. **Financial writes are guarded batches**, not interactive transactions.
5. **Every external event is verified, stored and replay-safe.**
6. **No synchronous dependency on a partner inside a customer request** where a queued workflow is safer.
7. **Fail closed for money movement**, fail open for read-only marketing where safe.
8. **D1 is used where proven**, with a managed PostgreSQL fallback for invariants it cannot meet.

## 3. Target topology

```
Web (React)              Android (Capacitor)          Partner / Bank
     │                          │                            │
     └──────── HTTPS ───────────┴──────────────┬─────────────┘
                                               │ webhooks (signed)
                                     Cloudflare edge
                        ┌────────────────────────────────────────┐
                        │ WAF · Rate limiting · Turnstile · Access│
                        └──────────────────┬─────────────────────┘
                                           │
                        ┌──────────────────▼─────────────────────┐
                        │ Worker: static assets + SPA fallback    │
                        └──────────────────┬─────────────────────┘
                                           │ /api/*
                        ┌──────────────────▼─────────────────────┐
                        │ Worker API (TypeScript)                 │
                        │ auth · customers · accounts · money     │
                        │ loans · PFM · admin · webhooks          │
                        └───┬──────────┬──────────┬──────────┬────┘
                            │          │          │          │
                          D1        R2 (private) Queues   Durable Objects
                       (records)    (documents)  (events)  (coordination only)
                            │          │          │
                            └──────────┴────┬─────┴───────────┐
                                            │                 │
                                       Workflows          Cron Triggers
                                  (onboarding, transfer,   (recon, reminders,
                                   reconciliation)         statements, cleanup)
                                            │
                                   Partner adapter layer
                                            │
                                   Licensed bank / BaaS
```

## 4. Component responsibilities

### 4.1 Workers Static Assets

- Serve the compiled React app and SPA fallback.
- Long-cache hashed assets; no-store for HTML.
- Security headers, CSP, HSTS.
- No secrets in the bundle.
- Android continues to bundle assets locally; it does not depend on the web host for UI.

### 4.2 Workers API

Suggested modules:

```
workers/api/src/
  auth/            sessions, CSRF, step-up, RBAC
  customers/       profile, KYC, documents
  accounts/        partner accounts, balances, details
  money/           deposits, withdrawals, transfers, beneficiaries
  savings/         partner savings + planning goals
  pfm/             income, expenses, budgets, reports
  loans/           existing lending parity
  admin/           operations, reconciliation, disputes, audit
  partner/         adapters, webhook verification, status mapping
  shared/          money (kobo), errors, idempotency, validation
```

Rules:

- Money is integer kobo at the boundary and in storage.
- Zod-style schema validation at every boundary.
- Domain errors are stable codes, not SQL text.
- No handler performs more than one guarded financial batch.
- Partner calls are wrapped with timeout, idempotency and status recording.

### 4.3 D1

Use for:

- Identity, sessions, roles, permissions.
- Customer and KYC metadata.
- Accounts, beneficiaries, transaction intents and statuses.
- Ledger and reconciliation records.
- Audit and idempotency records.
- PFM entries and budgets.
- Loan tables after parity approval.

Do **not** use D1 as the authoritative store of partner-held funds. Partner balance and ledger extracts are authoritative; D1 stores verified snapshots and internal accounting.

Operational rules from Phase 2 / ADR-001:

- Batched writes only.
- Operation-token guards for every conditional transition.
- Guard tables with CHECK constraints; D1 rejects `RAISE()`.
- Explicit zero-row checks; a zero-row update does not abort a batch.
- Bound parameters only.
- No floating point.
- Re-read and verify after a committed batch.

### 4.4 R2

- Private bucket per environment.
- KYC documents, statements, receipts, reconciliation files, webhook payloads.
- Signed, short-lived URLs.
- Object keys never contain raw PII.
- Encryption, retention and deletion policy.
- No public bucket.

### 4.5 Queues

Use for work that must not block a customer request:

- Partner webhook processing.
- Deposit/withdrawal/transfer status polling.
- Notification fan-out.
- Statement generation.
- Reconciliation imports.
- Dead-letter handling and replay.

Every message carries an event id and idempotency key. Consumers are idempotent.

### 4.6 Workflows

Use for multi-step, long-running processes with retries and human steps:

- Account opening: KYC → partner submission → approval → account creation.
- Transfer: validate → partner call → poll → settle → notify.
- Dispute: intake → evidence → partner case → decision → credit/reversal.
- Daily reconciliation: import → match → classify → exception routing → close.

Workflow steps must be idempotent and resumable.

### 4.7 Cron Triggers

- Partner status reconciliation every few minutes for `unknown` items.
- Daily settlement and reconciliation.
- Statement generation.
- Reminder and overdue jobs.
- Session, idempotency and event retention cleanup.
- Partner health probe.

### 4.8 Durable Objects

Not adopted initially. Candidate only for:

- Per-account or per-transfer serialisation when batched guards cannot express an invariant.
- Rate/velocity counters requiring strong consistency.
- Webhook ordering per partner account.

Revisit thresholds are in `ADR-001-D1-COORDINATION.md`.

### 4.9 Partner adapter layer

Interface (conceptual):

```ts
interface BankingPartner {
  createCustomer(input): Promise<PartnerCustomer>
  submitKyc(input): Promise<PartnerKycResult>
  openAccount(input): Promise<PartnerAccount>
  getBalances(accountRef): Promise<PartnerBalances>
  listTransactions(accountRef, range): Promise<PartnerTransaction[]>
  nameEnquiry(input): Promise<NameEnquiryResult>
  initiateTransfer(input): Promise<PartnerTransfer>
  getTransfer(reference): Promise<PartnerTransfer>
  initiateWithdrawal(input): Promise<PartnerWithdrawal>
  verifyWebhook(raw, headers): VerifiedEvent
}
```

Adapters normalise partner states into the internal model. No partner-specific field leaks into the frontend.

## 5. Primary flows

### 5.1 Deposit

```
Partner webhook → verify signature → store raw event
→ enqueue → idempotent credit/record → update account snapshot
→ enqueue notification → audit
```

If the webhook is missed, Cron polls partner by reference.

### 5.2 Withdrawal / transfer

```
Customer confirms (step-up) → validate limits and balance
→ create instruction + idempotency key (guarded batch)
→ call partner → store partner reference/status
→ respond "processing"
→ workflow polls / webhook updates → success | failed | reversed
→ receipt + notification + reconciliation
```

### 5.3 Account opening

```
Consent → KYC tier check → partner customer → partner account
→ store partner-issued number → activate → notify
```

### 5.4 Reconciliation

```
Cron → partner extract to R2 → import to staging tables
→ match on partner id/amount → classify → exception queue
→ operations clears → signed summary
```

## 6. Security architecture

| Layer | Control |
| --- | --- |
| Edge | WAF managed rules, rate limits, bot protection, Turnstile on public forms |
| Admin | Cloudflare Access in front of internal admin hostnames |
| API | Session + CSRF, RBAC, customer scoping, request ids |
| Money movement | Transaction PIN/biometric step-up, limits, idempotency |
| Partner | mTLS/OAuth/signature, secret rotation, IP allowlist |
| Webhooks | Signature, timestamp, replay window, unique event id |
| Data | D1 encryption at rest, R2 private, TLS in transit |
| Secrets | Workers secrets; never in Git, bundle, APK or AI context |
| Audit | Append-only, exportable, retained |
| Monitoring | Structured logs, metrics, alerts, anomaly review |

Cloudflare Access must protect staff tooling without blocking customer auth or partner callbacks. Separate hostnames or path policies are required.

## 7. Environments

| Environment | Data | Partner | Purpose |
| --- | --- | --- | --- |
| Development | Synthetic | Mock adapter only | Local build and tests |
| Staging | Synthetic | Partner sandbox | E2E, QA, Android |
| Production | Real | Partner production | Live, after approval |

Each environment has isolated D1, R2, Queues, secrets and Workers. Staging never receives production customer records.

## 8. Migration approach

1. Keep Laravel/PostgreSQL as reference.
2. Build Workers modules behind the same API contract.
3. Run identical test cases against both.
4. Migrate read-only modules first.
5. Migrate financial writes only after D1 banking test plan passes.
6. Dual-run only under controlled reconciliation; never uncontrolled dual writes.
7. Cutover per module with rollback.
8. Retire Laravel only after full parity and sign-off.

Detailed sequencing: `05-DATABASE_MIGRATION_PLAN.md`.

## 9. Observability and SLOs

- Request id propagated to partner calls and events.
- Metrics: request rate, error rate, p50/p95/p99, partner latency, webhook lag, queue depth, reconciliation exceptions, unknown transactions.
- Alerts: partner error spike, webhook signature failures, unknown > threshold, queue backlog, recon mismatch, auth failure spike.
- Dashboards per module and per partner.
- Logs exclude secrets, PINs, OTPs and raw documents.

Initial SLO targets:

| Flow | Target |
| --- | --- |
| Read APIs | p95 < 800 ms |
| Auth | p95 < 1 s |
| Transfer initiation | p95 < 1.5 s excluding partner |
| Webhook processing | p95 < 5 s |
| Unknown transaction resolution | < 15 min via poll |
| Daily reconciliation | complete before 10:00 local |

## 10. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| D1 cannot express an invariant | Guarded batch, DO fallback, PostgreSQL fallback |
| Partner outage | Queue, retry, status polling, honest pending copy |
| Duplicate money movement | Idempotency, unique partner references, reconciliation |
| Webhook forgery/replay | Signature, timestamp, event id, raw storage |
| Cloudflare vendor lock-in | Adapter layer, portable SQL, export/restore rehearsed |
| Cost growth | Usage budgets, alerts, per-environment isolation |
| Access misconfiguration exposes admin | Separate hostnames, Access, tests |
| Android points at unstable staging | Named tunnel or Workers API before device QA |

## 11. Decisions required before build

1. Partner and licensing model.
2. D1 vs D1 + DO vs managed PostgreSQL for banking writes.
3. Admin hostname and Access policy.
4. Queue/Workflow ownership and retry policy.
5. Statement and receipt formats.
6. Retention and data-residency requirements.
7. Production domain, DNS and certificate ownership.
8. Budget approval for paid Cloudflare services.
