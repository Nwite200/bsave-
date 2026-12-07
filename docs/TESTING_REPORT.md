# Testing Report

## Automated backend tests

`cd backend && php artisan test` → **27 passed, 129 assertions**.

Covered:
- Mandatory ₦100,000 / 6-month quote: interest ₦36,000; insurance ₦5,000; annual charge ₦2,500; total ₦143,500; deposit ₦10,000; monthly ₦23,916.67; final ₦23,916.65.
- Schedule component reconciliation and deposit exclusion from revenue.
- Zero, negative and excessive inputs rejected.
- Public quote API.
- Payment idempotency (replay returns original, one payment row), ledger entry creation and balanced books.
- Customer data isolation across loan endpoints and dashboard.
- Maker-checker: assigned credit officer cannot approve; independent admin can; approval audit recorded.
- Regulatory gate blocks live disbursement with HTTP 423.
- Dashboard counts from seeded records; environment simulation flag.
- Customer registration, scoped profile creation and consent records.
- AI public/customer/admin greetings, role-scoped admin greetings with live counts, consented lead capture, sensitive-number refusal and AI sensitive-action refusal.
- Separate staff login rejects customer credentials and accepts staff.
- WebAuthn options require an enrolled credential and enforce staff/customer portal separation.
- AI refuses approve/disburse commands.
- Cross-origin mobile CSRF endpoint is disabled by default and returns a session-bound token when `MOBILE_CROSS_ORIGIN_AUTH=true`.
- Standalone APK with bundled React assets, HTTPS staging API, no localhost/ADB dependency; emulator login, dashboard, AI, deep links, session restore and offline banner verified.
- Baseline security headers on API responses; HSTS and restrictive CSP on HTTPS production responses; no HSTS over plain HTTP.

## Frontend verification

`npm run build` succeeds (TypeScript + Vite production build). Browser smoke test via headless Chrome: login as admin succeeds, `/admin` renders live KPI data, charts and queues; no page exception observed. Public page and calculator verified against API numbers. Some earlier console noise came from React render-time navigation and was corrected.

## Brand and motion checks

- Real logo asset verified at 1080×959 and derivatives generated without redrawing.
- Intro runs once per session, does not replay on internal navigation, and clears under reduced motion in ~0.8s.
- Click animation replays on the public header, auth logo, footer and dashboard logos.
- Phone mockup transform changes with scroll on desktop and mobile; reduced-motion disables the movement.
- TypeScript/Vite production build passes with the new assets.
- Public calculator now uses a CSRF-safe GET; repeated public visits return the mandatory quote without a 419.
- Logo click animation replays across three consecutive clicks and navigation waits ~680ms so the animation is visible.
- Campaign cards remain fully legible on desktop and mobile; brand value cards are illustrative only.
- Intro is visible on consecutive full reloads and the footer replay control restores it without a reload.
- Every logo click mounts the global logo-burst overlay and delays navigation long enough to see it.
- Global loader verified on public navigation, customer login, admin navigation and AI messages; clears after completion or failure and respects reduced motion.
- Inner pages receive automatic card reveals and campaign bands (loans, calculator, savings, how-it-works, eligibility, about).

## Android build verification

| Check | Method | Result |
| --- | --- | --- |
| Web production build | `npm run build` | Pass |
| Capacitor sync | `npx cap sync android` | Pass — 4 plugins registered after removing the legacy status-bar plugin |
| Debug APK build | `./gradlew clean assembleDebug` | **BUILD SUCCESSFUL** |
| APK metadata | `aapt2 dump badging` | `ng.budgets.app`, label `Budget S`, target SDK 36, min SDK 24 |
| APK signature | `apksigner verify --print-certs` | Debug certificate verified |
| APK size | `stat` | 13,463,519 bytes (12.8 MiB; standalone QA build) |
| Packaged web app | `unzip -l` | `assets/public/index.html` and `assets/public/offline.html` present |
| Manifest hardening | merged manifest inspection | Backups off, data-extraction rules, cleartext off, network security config, deep links, `adjustResize` |
| Debug cleartext overlay | `aapt2 dump xmltree` | Only `localhost` and `10.0.2.2` permitted in debug; release config remains deny-all |
| Splash assets | `capacitor-assets generate` | 136 density-specific light/dark splash files generated |
| Onboarding UI | Chromium at 390×844 via dev preview | 3 slides, no JavaScript errors |
| Offline recovery | Chromium at 390×844 | Renders, no JavaScript errors, retry target present |
| Emulator install | Android 36 ARM64 AVD, `adb install -r` | Success |
| Standalone bundled APK | No `server.url`; WebView origin `https://localhost` | Success |
| HTTPS staging login | Cloudflare Quick Tunnel + separate `budget_s_staging` DB | Login, `/auth/me`, dashboard, AI and session restore passed |
| Cross-origin CSRF | `/api/csrf-token`, `SameSite=None`, third-party cookie | Passed in Android WebView and curl |
| Physical device | Target phone | **PENDING — owner testing; not claimed as passed** |
| Runtime matrix | Emulator + WebView CDP | Onboarding, session persistence/expiry, biometric success/fallback, resume lock, warm/cold deep links, back navigation, offline banner, first-load recovery, 320/412 dp |
| Automated mobile QA | `npm run qa:android` | **PASS** — 0 failures |
| Release guard | `./gradlew verifyReleaseServerUrl` | Fails on localhost and is wired into `preReleaseBuild` |
| Permissions | `dumpsys package` | Only `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT` |

The debug APK was installed and exercised on an Android 36 ARM64 emulator with an enrolled fingerprint. Physical-device testing is still required for production; see `docs/ANDROID_QA_REPORT.md`.

## Manual checks still recommended

- Install the debug APK on physical Android 12–16 hardware and run the remaining device matrix in `docs/ANDROID.md`.
- Full responsive sweep on physical iOS/Android.
- Upload every permitted file type and test PDF preview.
- Replay duplicate payment provider callbacks under concurrent load.
- Run a VAPT and accessibility audit (WCAG 2.2 AA).
- Load test with 100k customers/loans and verify index/query plans.
- Test reminder scheduling and provider delivery with real sandbox credentials.
- Test real Face ID/Touch ID and Android fingerprint enrollment on physical devices, including Android app-lock enable/unlock/cancel and device-credential fallback.
- Test the intro/logo/phone motion on physical iOS Safari and low-end Android devices.
- Validate exported CSVs in spreadsheet tooling and reconcile to ledger.

## Not tested / blocked

Real KYC, payment gateway, SMS/WhatsApp delivery, live disbursement, production Ollama/Piper/Whisper, savings collection and dividend flows are not active and therefore not integration-tested.
