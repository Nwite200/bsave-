# System Architecture

## Shape

Budget S is a two-tier modular monolith: a Laravel JSON API and a React single-page application. The same API is intended for the future Flutter/PWA client; no financial data is duplicated per client.

```
Browser / PWA / future Flutter
          |
   React SPA (Vite, 5180)  --cookie/session/CSRF-->  Laravel API (8000)
                                                       |
                             PostgreSQL 16  |  Redis-ready cache/queue  |  private local/S3 documents
                                                       |
                                             scheduled reminders + status refresh
                                                       |
                             provider adapters (KYC, payments, SMS, WhatsApp, email, AI)
```

## Domain modules

- **Identity & access:** roles, granular permissions, Sanctum session auth, separate staff gateway, email/phone verification, 2FA challenge, WebAuthn biometrics, audit trail.
- **Customers & KYC:** customers, addresses, consents, businesses, guarantors, private documents, KYC records, verification requests, provider integrations.
- **Lending:** products, applications with pricing snapshots, maker-checker approvals, agreements, loans, schedules, transactions, deposits, insurance.
- **Money:** idempotent payments, component allocations, double-entry ledger, reversals, refunds, trial balance, exports.
- **Operations:** collections, reminder engine, communications, complaints/support, reports.
- **Savings & Goals:** planning-only goals and planned contributions. Never a deposit account.
- **AI (Sandra):** page-aware greetings, customer/admin context, deterministic tools, consented lead capture, optional self-hosted model, conversation/action logs.
- **Android:** Capacitor 8 shell loading the tested React application with native splash, branded launch, onboarding, biometric app lock, deep links, back navigation and offline recovery. No separate financial database.
- **Global loading:** one provider, one real-logo loader, navigation observer, Axios interceptors and contextual operation messages. See `GLOBAL_LOADING.md`.

## Key services

| Service | Responsibility |
| --- | --- |
| `LoanCalculator` | BCMath pricing, schedule generation, rounding adjustment, early settlement quote |
| `LoanApplicationService` | Product validation, snapshot capture, approval/rejection, agreement acceptance and loan creation |
| `RepaymentService` | Locked, idempotent payment confirmation, oldest-first allocation, reversal and recomputation, deposit refunds |
| `LedgerService` | Balanced journal posting, disbursement/repayment/refund journals, reversals |
| `RegulatoryGate` | Live-lending and savings-collection gates using an out-of-band compliance key |
| `ReminderService` | Configured offsets, channel templates, dedupe keys, communication logs |
| `AssistantService` | Intent detection, permission-scoped tools, masked data, optional Ollama, sensitive-action refusal |
| `AuditLogger` | Actor, action, before/after, IP, user agent and request ID |

## Non-negotiable invariants

1. Money is stored and calculated as decimals. No floating point arithmetic in financial services.
2. Posted ledger and payment records are immutable. Corrections use reversals.
3. Every financial posting has a unique idempotency key.
4. A loan's pricing snapshot never changes after application.
5. Live disbursement requires both an approved regulatory status and a server-held compliance key.
6. Customers are scoped to their own records at query level.
7. The AI cannot approve, disburse, transfer, deduct, refund or change permissions.
8. Provider checks and message deliveries are never claimed unless a provider confirms them.

## Brand and interaction layer

- `BrandLogo` is the single brand component used by the public site, auth screens, customer portal, admin sidebar and footer. It uses the original Budget Save artwork and replays a full-screen click celebration (rising logo, gold shimmer, emerald glow, orbit rings) without distorting the logo.
- `BrandIntro` is mounted once at the app root. It reveals the real logo, tagline, arrow and shimmer on each full page load, then fades into the app. It does not replay on internal route changes, and is shortened when `prefers-reduced-motion` is set. It can be replayed with `?intro=1`.
- Public pages add restrained motion: a route transition, page-wide scroll progress, automatic viewport/staggered card reveals, scroll-linked word illumination, layered value-card campaign bands and a phone mockup that translates/rotates with scroll. All motion uses transform/opacity only and disables under reduced-motion.
- The campaign section adapts the supplied fintech references with Budget S emerald/gold value cards. No competitor copy, claims or app-store badges are reproduced; illustrative values are labelled and approval is never guaranteed.
- The Android/PWA client reuses the same animation tokens, timings and reduced-motion policy; the native shell adds no parallel design system.

## Future phases

- Phase 2: activated KYC/payment/SMS/WhatsApp/email adapters with sandbox credentials, reconciliation, credit bureau.
- Phase 3: production Ollama/Piper/Whisper deployment, PWA offline shell, Flutter app, device biometrics.
- Phase 4: savings/dividends only under an authorised legal and financial structure, plus multi-branch expansion.
