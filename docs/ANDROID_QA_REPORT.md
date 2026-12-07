# Budget S Android QA Report

**Base commit:** `98a6d45`. **QA fix commit:** `720c73b`.  
**Environment:** macOS, Android 36 (API 36) ARM64 emulator, 1080×2400 at 420 dpi, JDK 21, Capacitor 8, Laravel 12  
**Artifact:** debug APK `ng.budgets.app`, 13,463,255 bytes (12.8 MiB)  
**Production release:** not generated, by instruction. **Standalone HTTPS-staging QA APK:** see [ANDROID_STAGING_QA.md](ANDROID_STAGING_QA.md).

## Executive assessment

The debug Android shell is functional and passed the emulator runtime matrix below. The audit found and fixed ten defects that would have caused failed deep links, a login race, a non-engaging app lock, session loss, back-navigation loops, mobile horizontal overflow, invisible status-bar icons, a public-site flash before the authenticated dashboard, and a misleading biometric fallback.

The build is **ready for internal debug/UAT distribution**. It is **not ready for a production store release**. Production blockers remain: a signed AAB/APK, a physical-device matrix, the production HTTPS origin, verified App Links/`assetlinks.json`, a release-mode minify/shrink test, Play Integrity/certificate-pinning decisions, and a decision on screenshot protection for financial screens.

## Runtime environment

- Emulator image: `system-images;android-36;default;arm64-v8a`
- AVD: `budgets_qa`, Pixel 6 profile
- Display: 1080×2400, 420 dpi (≈411 dp), software GPU
- Device PIN and fingerprint enrolled through the Android Settings flow
- API access: `adb reverse tcp:5180 tcp:5180` → host Vite dev server; Laravel API proxied to port 8000
- WebView inspected through the Chrome DevTools Protocol on `localhost:9222`
- Emulator System UI produced ANRs during the first boot because of software rendering; `hide_error_dialogs` was set for the remaining tests. That is an emulator performance artifact, not an app crash.

## Verified runtime results

| Area | Test | Result |
| --- | --- | --- |
| Build | `./gradlew clean assembleDebug` | **BUILD SUCCESSFUL** |
| Install | `adb install -r app-debug.apk` | Success |
| Native splash | Cold launch capture | Android 12+ adaptive splash shown |
| Animated launch | Replay / cold launch | Logo, gold arrow, emerald glow, shimmer and tagline render correctly |
| Onboarding | First launch after app-data clear | Three slides shown once; Skip/Next/Get started works |
| Session cookie | WebView `Network.getCookies` | `budget-s-session`; domain `localhost`; path `/`; **HttpOnly**; SameSite **Lax**; correct expiry |
| Auth persistence | Force-stop → cold launch | Restored `/portal`; no onboarding; session retained |
| Warm launch | Home → relaunch | 284 ms activity resume; URL `/portal`; no intro replay |
| Expired session | Clear cookies → protected route | Redirected to `/login?next=%2Fportal` |
| Logout | Admin UI sign-out | Redirected to `/staff/login?next=%2Fadmin`; protected route blocked |
| Login race | Delayed first `/auth/me` 401 | New login remained on `/portal`; stale 401 ignored |
| Customer financial pages | Dashboard, loans, repayments, savings, applications, KYC, profile, new application | All rendered with live data; no horizontal overflow |
| Calculator | Native `/calculator` | Backend quote shown: ₦23,916.67 monthly, ₦143,500 total |
| Admin pages | Dashboard, leads, applications, KYC, collections, reports, assistant | All rendered; no horizontal overflow |
| Biometric fallback | Lock with biometrics removed | Sign-out fallback shown; no false unlock; sign-out works |
| Biometric success | Fingerprint enrolled, lock on resume | System prompt shown; emulator fingerprint unlocked the app |
| App lock resume | Background 12 s → foreground | Lock re-engaged; fingerprint unlock required |
| Deep link, warm | `budgets://open/loans/personal` | Navigated to `/loans/personal` |
| Deep link, query | `budgets://open/calculator?amount=250000` | Query preserved |
| Deep link, cold | Force-stop → `budgets://open/portal/repayments` | Opened `/portal/repayments` after session restore |
| Deep link, HTTPS | `https://budgets.ng/loans/business` | Navigated to `/loans/business` when forced to the app |
| Back navigation | Nested → dashboard → back | Nested → `/portal`; dashboard back exits to launcher |
| Offline banner | CDP network offline / online | Banner appears and clears correctly |
| First-load offline | Remove `adb reverse`, cold launch | Bundled `offline.html` shown at `https://localhost/offline.html` |
| Offline retry | Restore tunnel → Try again | Recovered into the app/login flow |
| Permissions | `dumpsys package` | Only `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT` |
| Release guard | `./gradlew verifyReleaseServerUrl` | Fails on localhost; wired into `preReleaseBuild` |
| Responsive 320 dp | `wm size 640x1136`, density 320 | No horizontal overflow |
| Responsive 412 dp | `wm size 824x1830`, density 320 | No horizontal overflow |
| Login accessibility | Field labels / password toggle | Labels associated; toggle hit area 44 px |
| Automated mobile QA | `npm run qa:android` | **PASS** (see below) |

### Automated mobile QA coverage

`frontend/scripts/android-qa.mjs` runs against the shared web layer at Android viewports:

- Public pages at 320×568, 360×800, 390×844, 412×915 and 768×1024: no document or layout-viewport overflow, no page exceptions.
- Customer login, HttpOnly cookie attributes, reload persistence, nine portal pages, and expired-session redirect.
- Delayed `/auth/me` race test proving a stale 401 cannot undo a newer login.
- Admin login and ten admin pages.
- Live calculator quote.
- Onboarding at 320×568 and 390×844.
- Bundled offline page.
- Login field labels and tap-target observations.

Backend suite remains **25 tests, 125 assertions passing**.

## Issue register

### Critical — fixed

| # | Issue | Fix | Verification |
| --- | --- | --- | --- |
| C1 | Cold-start deep links were dropped by launch-URL effect cleanup/StrictMode remount. | Launch URL handling is remount-safe and uses a callback ref; dedupes repeated URLs. | Cold `budgets://open/portal/repayments` opened the repayments page. |
| C2 | A late initial `/auth/me` 401 could clear a session created by a newer login. | Added an auth-version guard; only the current check may mutate user state. | Delayed-401 race test keeps `/portal`. |
| C3 | App lock never engaged on cold start because the effect was cancelled before reading the preference. | One-shot lock initialization keyed to `user.id`, independent of user-object identity. | Cold launch showed the unlock screen. |
| C4 | App lock did not re-engage after backgrounding. | Added `appStateChange` handling, a 10-second grace period and biometric-prompt suppression. | 12-second background → lock screen. |
| C5 | WebView session cookies were not explicitly flushed before process death. | `MainActivity.onPause()` calls `CookieManager.flush()`. | Force-stop/relaunch restored `/portal`. |
| C6 | Back at `/portal` or `/admin` could loop through login/history instead of exiting. | Dashboard roots exit the app; nested routes use history with a role-aware fallback. | Nested → dashboard → launcher verified. |
| C7 | Animated skew/marquee elements widened the Android layout viewport, causing horizontal page scrolling on public pages. | Added `overflow-x: clip` to `html` and `body`. | 320–768 dp overflow checks pass. |
| C8 | Status-bar icons were invisible because the legacy StatusBar plugin did not control Capacitor 8 SystemBars. | Removed the legacy plugin and use `SystemBars` with `LIGHT` style in config and JS. | Dark time/battery/Wi-Fi icons visible on cream. |
| C9 | Authenticated cold start briefly exposed the public homepage before routing. | Added a native boot cover until session/onboarding routing resolves. | Cold-start sample showed launch cover/loader, then dashboard. |
| C10 | When biometrics were unavailable, the lock auto-prompted and displayed a misleading red error. | Auto-prompt only when biometrics are available; otherwise show sign-out fallback. | Fallback screen has no red error. |
| C11 | An offline logout could leave the HttpOnly session cookie on the device and restore the session later. | Native logout clears the WebView cookie jar with `CapacitorCookies.clearAllCookies()`. | Logout cleared all cookies; protected route redirected to login. |
| C12 | A session-long deep-link dedupe ref ignored the same link when it was opened again later. | Dedupe now compares against the current URL instead of a permanent ref. | Same warm deep link worked again after navigating away. |

### High — open before production

| # | Issue | Required action |
| --- | --- | --- |
| H1 | No physical Android device test. | Run the matrix on at least one low/mid-range physical device and one Android 12/13/14/16 device. |
| H2 | No signed release APK/AAB. | Generate the keystore, configure release signing, enable/test R8, build and verify the AAB. Requires owner approval. |
| H3 | Production HTTPS origin and verified App Links are not configured. | Set `CAP_SERVER_URL`, replace `budgets.ng` if needed, publish `assetlinks.json`, then enable `autoVerify`. |
| H4 | The shell loads a remote web origin; it is not offline-first. | Decide whether to bundle the SPA plus a same-origin API, or accept network dependency with the offline recovery page. |
| H5 | No Play Integrity, certificate pinning, root/tamper detection. | Add before handling real money or sensitive production accounts. |
| H6 | No `FLAG_SECURE` / screenshot protection. | Decide screen-level or app-level screenshot blocking for financial data. |
| H7 | App lock is a local UI control; it does not re-authenticate the server session. | Consider a short server re-auth window or step-up authentication for high-risk actions. |
| H8 | Release minify/shrink is not enabled or tested. | Enable R8, test Capacitor/WebView reflection, then verify the release build. |

### Medium — recommended

| # | Issue | Detail |
| --- | --- | --- |
| M1 | Dense admin/portal icon controls below 44 dp. | Notifications, avatar, menu, save button and sidebar links need a touch-target pass. |
| M2 | Login page scrolls 69 px at 411 dp. | Not broken, but the staff link sits just below the first viewport. Tighten vertical spacing or add safe bottom padding. |
| M3 | Native splash adaptive icon has a square white plate inside the green mask. | Create a rounded/transparent splash icon for a more premium Android 12+ splash. |
| M4 | `navigator.onLine` cannot detect captive portals. | Keep request-level error handling; consider a reachability probe before showing the offline banner. |
| M5 | No Android dark theme for the app UI (splash supports dark mode). | Product decision; add a theme pass if required. |
| M6 | New AI leads do not trigger email/SMS alerts. | Existing product gap; leads remain in the admin queue. |
| M7 | No push notifications. | Add FCM/notification channels if production requires repayment or KYC alerts. |

### Low — cosmetic / maintenance

| # | Issue |
| --- | --- |
| L1 | `versionCode 1` / `versionName 1.0` must be bumped for any release. |
| L2 | Public copy and brand still mix “Budget S” and “Budget Save”. |
| L3 | `allowBackup` and cleartext are correctly locked down; keep the debug-only network security overlay out of a bundled-release refactor. |
| L4 | Consider removing the unused CocoaPods/legacy status-bar references from documentation and scripts. |
| L5 | Add a launch-time performance budget for real hardware; emulator timing is not representative. |

## Verification commands

```bash
# Web build + Android sync + debug APK
cd frontend
npm run android:sync
cd android
JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home \
  ANDROID_HOME=$HOME/Library/Android/sdk \
  ./gradlew clean assembleDebug

# Install and run
adb reverse tcp:5180 tcp:5180
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n ng.budgets.app/.MainActivity

# Automated mobile QA (Vite + API must be running)
cd ../.. && cd frontend && npm run qa:android

# Backend
cd backend && php artisan test

# Release guard (must fail with localhost)
cd frontend/android && ./gradlew verifyReleaseServerUrl
```

## Evidence

- `docs/previews/android-splash.png`
- `docs/previews/android-launch.png`
- `docs/previews/android-onboarding-1.png` … `-3.png`
- `docs/previews/android-customer.png`
- `docs/previews/android-admin.png`
- `docs/previews/android-lock.png`
- `docs/previews/android-offline.png`
- `docs/previews/android-320.png`

## Final readiness

- **Internal debug/UAT:** ready.
- **Device QA:** pending physical-device pass; emulator matrix passed.
- **Signed release:** pending owner approval and signing configuration.
- **Google Play:** not prepared, not submitted, and must not be published without explicit approval.
