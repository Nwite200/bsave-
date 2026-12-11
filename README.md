# Budget Save

A production-structured digital banking and financial-management platform for the Nigerian market, currently delivering a sandbox wallet, payments, savings, lending, KYC, ledger accounting and an AI assistant. **Budget Save** is a trading name of Budget Save International Limited.

> **Expansion in progress.** Budget Save is being expanded from a lending platform into a digital banking platform. The customer journey (wallet, deposits, transfers, savings, loan repayment) now works in a clearly labelled **sandbox** with test funds. Live banking requires a licensed partner; see **[docs/banking](docs/banking/README.md)** and **[the partner decision](docs/banking/PARTNER_DECISION.md)**.

> **Regulatory status: unapproved / simulation.** Budget Save is a trading name of Budget Save International Limited. Neither is a licensed bank, microfinance bank, or deposit-taking institution. All wallet, payment and savings balances in this repository are sandbox test funds; no real customer funds are held or moved. Live disbursement and banking are disabled until a licensed partner is connected.

## Banking expansion planning pack

Read **[docs/banking/README.md](docs/banking/README.md)** first. It contains the existing-application audit, product requirements, partner integration requirements, Cloudflare architecture, D1 banking test plan, database migration plan, banking operations workflow and regulatory launch dependencies.

No banking code, fake account numbers, simulated balances or real money movement are added until that pack is reviewed and a licensed partner is selected.

## Hosting

The website, portal and API proxy are on Cloudflare. Laravel still runs on the Mac behind a named Cloudflare Tunnel. To run with the Mac off, deploy the backend using **[docs/HOSTING_CUTOVER.md](docs/HOSTING_CUTOVER.md)** (`render.yaml` and `backend/Dockerfile` are included).

## Live deployment

| Interface | URL |
| --- | --- |
| Public website | https://budgetsavebank.com |
| Public website (www) | https://www.budgetsavebank.com |
| Staff portal | https://portal.budgetsavebank.com |
| Laravel API | https://api.budgetsavebank.com/api |
| Customer APK download | https://budgetsavebank.com/BudgetS-Bank-QA.apk |

The three frontends are independently built and deployed. See **[docs/FRONTEND_SEPARATION_DEPLOYMENT.md](docs/FRONTEND_SEPARATION_DEPLOYMENT.md)** for architecture, build commands, Worker mappings, release signing and outstanding production items.

> The API hostname currently proxies to a temporary Laravel Quick Tunnel. A stable Laravel host is required before the deployment is production-complete.

## Local development

| Interface | URL |
| --- | --- |
| Customer app | http://localhost:5180 → `/login` |
| Staff portal | http://localhost:4176/staff/login |
| Public website | http://localhost:4175 |
| Laravel API | http://localhost:8000/api |

Build the three frontends independently with `npm run build:website`, `npm run build:portal` and `npm run build:customer`.

## Banking partner

**Collections:** ALATPay (Wema Bank) provides each customer with a dedicated static Wema account for bank-transfer funding.

**Payouts:** Wema Merchant Payout integration is implemented with a ledger reservation, state machine, reconciliation, admin audit trail and customer withdrawal flow. Live transfers are disabled until the official Wema payout schema and production access are verified; a local simulator is available for testing. See **[docs/WEMA_PAYOUTS.md](docs/WEMA_PAYOUTS.md)**.

ALATPay (Wema Bank) provides each customer with a dedicated static Wema account for bank-transfer funding. ALATPay confirms collections; Budget Save credits the internal wallet ledger. Outbound transfers remain sandbox/manual until the ALATPay payout API is connected.

See **[docs/ALATPAY_INTEGRATION.md](docs/ALATPAY_INTEGRATION.md)** for setup, webhook, reconciliation and security notes.

## Sandbox products

- **VIP Investment** — 2.5% of principal paid monthly for 12 months, with the principal returned at maturity. Sandbox test funds only. See **[docs/VIP_INVESTMENT.md](docs/VIP_INVESTMENT.md)**.
- **Transaction history** — full wallet history with totals, filters, search and receipts at `/portal/activity`.

VIP Investment is a simulation and is disabled automatically in production. A public investment product requires approved terms, legal review and a licensed partner.

## Demo accounts (simulation data only)

| Role | Email | Password |
| --- | --- | --- |
| Super Administrator | `admin@budgets.ng` | `BudgetS!Admin2026` |
| Credit Officer | `credit@budgets.ng` | `BudgetS!Credit2026` |
| Collections Officer | `collections@budgets.ng` | `BudgetS!Collect2026` |
| Compliance Officer | `compliance@budgets.ng` | `BudgetS!Comply2026` |
| Customer | `customer@budgets.ng` | `BudgetS!Demo2026` |

Additional customers use `BudgetS!Demo2026`. All seeded loans are marked `is_test = true` and are labelled **Simulation** in the UI. Seed KYC statuses are explicitly documented as demonstration data, not real verification. Every demo customer ships with transaction PIN **1234**.

## Stack

- **Backend:** Laravel 12 API, PHP 8.5, Sanctum SPA session auth, PostgreSQL 16, database queue/cache drivers by default (Redis-ready).
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, TanStack Query, Recharts, React Router.
- **Android:** Capacitor 8 native shell (`ng.budgets.app`) with native splash, branded launch animation, onboarding, biometric app lock, deep links, back-button handling and offline recovery.
- **AI:** deterministic rule engine by default; optional self-hosted Ollama; browser SpeechRecognition/SpeechSynthesis; optional Whisper.cpp/Piper adapters.
- **Accounting:** decimal-only BCMath calculations and balanced double-entry ledger with idempotency keys and reversals.

## Quick start

```bash
# PostgreSQL
createdb budget_s
createdb budget_s_test

# API
cd backend
composer install
cp .env.example .env
php artisan key:generate
# configure DB_* and SANCTUM_STATEFUL_DOMAINS in .env
php artisan migrate:fresh --seed
php artisan serve --host=127.0.0.1 --port=8000

# Web app (second terminal)
cd frontend
npm install
npm run dev -- --host 0.0.0.0 --port 5180 --strictPort
```

Production web build: `cd frontend && npm run build`. Serve `frontend/dist` behind the same origin as the API, or configure `CORS_ALLOWED_ORIGINS` and `SANCTUM_STATEFUL_DOMAINS` for a split origin.

## Android app

The Android app wraps the existing React application with Capacitor. It reuses the same API, sessions, permissions and financial records.

```bash
cd frontend
npm install
# JDK 21 and Android SDK 36 are required
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=$HOME/Library/Android/sdk
npm run android:sync
cd android && ./gradlew clean assembleDebug

# Development install (Vite must be running on 5180)
adb reverse tcp:5180 tcp:5180
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Debug APK: `frontend/android/app/build/outputs/apk/debug/app-debug.apk` — 13,463,519 bytes (current standalone QA build), package `ng.budgets.app`, min SDK 24, target SDK 36, signed with the Android debug key. It is a development artifact, not a distributable release.

The launch sequence is native splash → animated Budget S reveal → first-launch onboarding (new visitors) → login or dashboard. Android 12+ splash, dark-mode splash, onboarding, biometrics, deep links, offline recovery and build instructions are documented in **[docs/ANDROID.md](docs/ANDROID.md)**.

> The debug APK was installed and exercised on an Android 36 ARM64 emulator, including session persistence/expiry, biometric success/fallback, resume lock, warm/cold deep links, back navigation, offline recovery and 320/412 dp layouts. Physical-device and signed-release testing remain outstanding.

**Automated Android/mobile QA:** `cd frontend && npm run qa:android` (requires the API and Vite dev server). It covers public responsive pages, customer/admin sessions, cookie attributes, reload persistence, session expiry, the delayed-session login race, financial screens, calculator, onboarding and offline recovery.

Full issue register and runtime evidence: **[docs/ANDROID_QA_REPORT.md](docs/ANDROID_QA_REPORT.md)**.

## Standalone QA APK (HTTPS staging)

A bundled QA APK is available for testing without the Mac's localhost or `adb reverse`. It packages `frontend/dist` and points at a protected HTTPS Laravel staging API backed by the separate `budget_s_staging` database.

- **Build mode:** bundled assets, no `server.url`
- **Staging auth:** Sanctum session + CSRF endpoint, `SameSite=None; Secure` cookie, third-party WebView cookie enabled
- **Temporary transport:** Cloudflare Quick Tunnel + HTTP Basic Auth
- **Artifact:** `/Users/a/Desktop/BudgetS-QA-Standalone-2026-12-07/BudgetS-QA-standalone.apk`
- **ZIP for Google Drive:** `/Users/a/Desktop/BudgetS-QA-Standalone-2026-12-07/BudgetS-QA-Standalone-2026-12-07.zip`
- **SHA-256:** printed in `SHA256SUMS.txt` and the package README

> The QA endpoint is temporary and depends on the Mac running the staging API and `cloudflared`; if either stops, the APK loses API access. Share the APK privately. Physical-device results must be recorded by the tester; emulator results are not a physical-device pass.

Setup, security trade-offs, build commands, transfer steps and the actual/PENDING test matrix are in **[docs/ANDROID_STAGING_QA.md](docs/ANDROID_STAGING_QA.md)**.

## Brand and motion system

The original supplied Budget Save artwork is preserved at `frontend/public/brand/budget-save-logo.jpg`; trimmed derivatives are used at runtime without redrawing the mark. The central `BrandLogo` component now plays a full-screen logo celebration — rising logo, gold shimmer, emerald glow, orbit rings and a replayable reveal — on every deliberate click, with navigation delayed just long enough for the motion to be seen. `BrandIntro` reveals the brand on every full page load (never on internal navigation) and can be replayed from the footer or `/?intro=1`; reduced-motion users get a short static fade. Personal loans, business loans and Savings & Goals use distinct campaign panels built from the supplied reference imagery, with third-party logos, contact details and product names cropped out and replaced with Budget S brand content. The public experience opens with the live phone mockup as the homepage hero, then keeps the loan studio as a second interactive stop. Every inner page begins with a branded hero or visual panel, carries emerald/gold editorial campaign bands and uses automatic card reveals, route transitions and a scroll-progress rail. Mono-inspired louvre textures and a capability marquee add quiet continuous motion. The motion language is adapted from the references studied (including legend.xyz and Mono) rather than copied.

## What works

- Registration, customer login and a separate staff access gateway, email/phone verification codes, optional email 2FA, password reset, RBAC and audit logging.
- WebAuthn biometric sign-in (Face ID, Touch ID, Android fingerprint, Windows Hello) for customers and staff, with device enrollment/revocation in security settings. Passwords remain the fallback.
- Standalone Android QA build with bundled assets and a remote HTTPS staging API; no localhost API or ADB reverse on the device.
- Public calculator using the same backend pricing service as every application.
- Personal/business products, immutable pricing snapshots, applications, maker-checker approval, customer agreement acceptance.
- KYC profile, private document upload/review, manual verification with provider checks explicitly left in `awaiting_provider` state.
- Loan schedules with rounding-adjusted final instalment, security deposits tracked separately, repayments, partial payments, idempotent posting, reversals, early-settlement quotes, deposit refunds.
- Double-entry ledger, trial balance, daily/monthly reports and CSV exports.
- Customer dashboard, loans, receipts, savings goals planner, notifications, complaints.
- Admin dashboard with live database metrics, customers, KYC, applications, loans, payments, collections, overdue, guarantors, deposits, insurance, products, reports, staff, permissions, audit logs and settings.
- Configurable reminder engine (`reminders:dispatch`) with dedupe and communication logs; scheduler registered in `routes/console.php`.
- **Sandra**, the named Budget S AI relationship/operations agent: page-aware and returning-visitor greetings, customer personalisation, role-specific admin intelligence, consented lead capture with an admin CRM, conversation context, voice, and sensitive-action refusal.
- One global Budget S loading identity for navigation, API actions, uploads, reports, payments and AI operations, with contextual messages and a safe minimum display time. AI chat uses a non-blocking compact loader because the assistant has its own typing state.
- Android shell: native splash, branded launch animation, first-launch onboarding, biometric app lock (including resume re-lock), cold/warm deep links, back navigation, offline recovery, session/cookie hardening and a release HTTPS guard.

## Deliberately not live

- Real BVN/NIN/liveness provider checks.
- Payment gateway initiation, provider callbacks and automated reconciliation.
- Live loan disbursement (blocked by `RegulatoryGate` / `COMPLIANCE_GATE_KEY`).
- Savings deposits, dividends, wallet transfers.
- SMS/WhatsApp delivery. Messages are queued and logged, never marked delivered without a provider.
- Self-hosted AI infrastructure. Ollama is optional; the assistant remains useful without it.

## Repository

```
backend/   Laravel API, migrations, seeders, services, tests
frontend/  React SPA (public site, customer portal, admin)
docs/      architecture, schema, API, security, deployment, testing and guides
```

## Tests

```bash
cd backend && php artisan test
cd frontend && npm run build   # TypeScript build check
```

Latest result: **27 tests, 129 assertions passing**, including the mandatory ₦100,000 / 6-month calculation, idempotent payments, customer isolation, maker-checker enforcement, regulatory blocking, balanced ledger, AI refusal of sensitive actions and production security headers. Android/mobile QA: **PASS** via `npm run qa:android`. Standalone HTTPS-staging APK: built, installed and exercised on the Android 36 emulator; physical-device testing remains pending.

## Visual previews

- [Sandra AI assistant](docs/previews/ai-assistant.png)
- [Sandra admin intelligence](docs/previews/ai-admin.png)
- [Android splash](docs/previews/android-splash.png)
- [Android launch animation](docs/previews/android-launch.png)
- [Android customer portal](docs/previews/android-customer.png)
- [Android admin leads](docs/previews/android-admin.png)
- [Android biometric lock](docs/previews/android-lock.png)
- [Android small-screen layout](docs/previews/android-320.png)
- [Android onboarding](docs/previews/android-onboarding-1.png)
- [Android offline recovery](docs/previews/android-offline.png)
- [Brand intro](docs/previews/brand-intro.png)
- [Logo click celebration](docs/previews/logo-burst.png)
- [Landing page](docs/previews/landing.png)
- [Campaign section](docs/previews/campaign-section.png)
- [Campaign mobile](docs/previews/campaign-mobile.png)
- [Mobile motion](docs/previews/mobile-motion.png)
- [Personal loans](docs/previews/personal-loans.png)
- [Savings & Goals](docs/previews/savings-goals.png)
- [Business loans](docs/previews/business-loans.png)
- [Global loader](docs/previews/global-loader.png)
- [Staff access gateway](docs/previews/staff-login.png)
- [Biometric enrollment](docs/previews/biometric-settings.png)
- [Customer dashboard](docs/previews/customer-dashboard.png)
- [Admin dashboard](docs/previews/admin-dashboard.png)
- [Admin reports](docs/previews/admin-reports.png)

## Documentation

- [System architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database schema](docs/DATABASE_SCHEMA.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Security](docs/SECURITY.md)
- [Deployment guide](docs/DEPLOYMENT_GUIDE.md)
- [Environment setup](docs/ENVIRONMENT_SETUP.md)
- [Testing report](docs/TESTING_REPORT.md)
- [Admin guide](docs/ADMIN_USER_GUIDE.md)
- [Customer guide](docs/CUSTOMER_USER_GUIDE.md)
- [Sandra AI assistant](docs/AI_ASSISTANT.md)
- [Cloudflare migration master plan](docs/CLOUDFLARE_MIGRATION_MASTER_PLAN.md)
- [Cloudflare staging health skeleton](https://budget-s-api-staging.blisslegacyfiles.workers.dev) (non-financial Phase 1)
- [Cloudflare static frontend preview](https://bsave.blisslegacyfiles.workers.dev) (static assets only; API migration pending)
- [Cloudflare-native architecture audit](docs/CLOUDFLARE_NATIVE_ARCHITECTURE.md)
- [Android application](docs/ANDROID.md)
- [Android QA report](docs/ANDROID_QA_REPORT.md)
- [Standalone staging QA APK](docs/ANDROID_STAGING_QA.md)
- [Global loading identity](docs/GLOBAL_LOADING.md)
- [Regulatory launch checklist](docs/REGULATORY_LAUNCH_CHECKLIST.md)

## Important product note

Pricing must receive legal and consumer-protection review before commercial activation. The refundable 10% security deposit is held separately and is never recognised as revenue. Historical applications and loans retain their pricing snapshot; later product edits cannot rewrite them.
