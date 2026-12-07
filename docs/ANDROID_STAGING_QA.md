# Standalone Android QA APK — HTTPS Staging

This document covers the independently installable QA APK: bundled React assets, a remote HTTPS Laravel staging API, protected temporary tunnel, and the exact test evidence.

## What this build is

- **Bundled React app:** `frontend/dist` is copied into the APK. The WebView loads `https://localhost` from local assets; there is no `server.url` and no Vite dependency.
- **Remote API:** `VITE_API_BASE_URL=https://<tunnel-host>/api`.
- **No device localhost use:** the device never calls `localhost:5180` or uses `adb reverse`.
- **Preserved auth:** Laravel Sanctum session cookies, CSRF validation, RBAC and permissions remain authoritative.
- **Separate data:** the API points at the `budget_s_staging` PostgreSQL database, never the production database.
- **Protected endpoint:** Cloudflare Quick Tunnel plus a temporary HTTP Basic Auth gate.
- **Debug/QA signed:** installable directly; not a Play Store release.

## Temporary endpoint architecture

```
Android APK (bundled web assets at https://localhost)
        │  HTTPS + credentialed CORS + Basic Auth
        ▼
Cloudflare Quick Tunnel (random trycloudflare.com host)
        │  HTTP on 127.0.0.1 only
        ▼
php artisan serve --env=staging  127.0.0.1:8001
        │
        ▼
PostgreSQL budget_s_staging  (local, not exposed)
```

Only the Laravel HTTP port is tunnelled. PostgreSQL, Redis, Vite and the host filesystem are not exposed.

### Important limitation

A Cloudflare **Quick Tunnel** is temporary and depends on the Mac running both `php artisan serve` and `cloudflared`. If the Mac sleeps or either process stops, the APK cannot reach the API. The URL also changes when the tunnel restarts, requiring an APK rebuild. This is acceptable for immediate QA but not a permanent staging deployment. A named Cloudflare Tunnel on an owned domain, or a small cloud-hosted staging environment, is the next step for a stable endpoint.

## Staging backend setup

### 1. Separate database

```bash
createdb budget_s_staging
cp backend/.env backend/.env.staging
# Set DB_DATABASE=budget_s_staging and the staging values below.
cd backend
php artisan key:generate --env=staging
php artisan migrate:fresh --seed --env=staging
```

`backend/.env.staging` is gitignored. It must never contain production credentials or production data.

### 2. Staging environment

Required values:

```dotenv
APP_ENV=staging
APP_DEBUG=false
APP_URL=https://<tunnel-host>

DB_DATABASE=budget_s_staging

SESSION_DRIVER=database
SESSION_SECURE_COOKIE=true
SESSION_HTTP_ONLY=true
SESSION_SAME_SITE=none
SESSION_DOMAIN=null

SANCTUM_STATEFUL_DOMAINS=localhost
CORS_ALLOWED_ORIGINS=https://localhost
MOBILE_CROSS_ORIGIN_AUTH=true

STAGING_ACCESS_USER=<random-user>
STAGING_ACCESS_PASSWORD=<random-password>
```

Why these values:

- The bundled WebView origin is `https://localhost`.
- The API is on a different HTTPS host, so the session cookie must be `SameSite=None; Secure`.
- `MOBILE_CROSS_ORIGIN_AUTH=true` enables `/api/csrf-token` and changes Sanctum's forced `SameSite=Lax` to `None` for staging only. The normal same-origin web app remains `Lax`.
- `SANCTUM_STATEFUL_DOMAINS` includes `localhost`; CORS allows `https://localhost` with credentials.
- `STAGING_ACCESS_*` protects the temporary tunnel with HTTP Basic Auth.

### 3. Start the staging API

```bash
cd backend
php artisan serve --host=127.0.0.1 --port=8001 --env=staging
```

### 4. Start the protected tunnel

```bash
cloudflared tunnel --url http://127.0.0.1:8001 --no-autoupdate
```

Take the `https://….trycloudflare.com` URL from the output and set `APP_URL` to it for generated links. The tunnel URL is not a production domain.

### 5. Verify HTTPS before building

```bash
TUNNEL=https://<tunnel-host>
AUTH=$(printf '%s:%s' "$STAGING_ACCESS_USER" "$STAGING_ACCESS_PASSWORD" | base64)

# Unauthenticated requests must be rejected
curl -sS -o /dev/null -w '%{http_code}\n' "$TUNNEL/up"          # 401
# Authenticated health check
curl -sS -o /dev/null -w '%{http_code}\n' -H "Authorization: Basic $AUTH" "$TUNNEL/up"  # 200
# Stateful CORS + CSRF token
curl -sS -H "Origin: https://localhost" -H "Authorization: Basic $AUTH" \
  "$TUNNEL/api/csrf-token"
```

## Build the standalone QA APK

The `https://localhost` origin is Capacitor's secure local origin, not the development Mac.

```bash
cd frontend
unset CAP_SERVER_URL

TUNNEL=https://<tunnel-host>
AUTH=$(printf '%s:%s' "$STAGING_ACCESS_USER" "$STAGING_ACCESS_PASSWORD" | base64)

VITE_API_BASE_URL="$TUNNEL/api" \
VITE_STAGING_AUTH="$AUTH" \
npm run build

npx cap sync android

cd android
JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home \
ANDROID_HOME=$HOME/Library/Android/sdk \
./gradlew clean assembleDebug
```

Output:

```
frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

Verify the standalone configuration:

```bash
cat android/app/src/main/assets/capacitor.config.json
# Must not contain "server" or "localhost:5180".
unzip -p app/build/outputs/apk/debug/app-debug.apk assets/public/index.html | head
```

The React bundle contains the HTTPS staging API base. Do not commit `dist`, the APK, `.env.staging`, or the Basic Auth value.

## Transfer and install

1. Copy the APK and `README.md` to a private Google Drive folder.
2. Download on the phone.
3. Allow **Install unknown apps** for the browser/file manager.
4. Install `BudgetS-QA-standalone.apk`.
5. Open Budget S, complete onboarding, and sign in.

The local QA package used during this audit is at:

```
/Users/a/Desktop/BudgetS-QA-Standalone-2026-12-07/
```

It includes the APK, a private-testing README, SHA-256 checksum and ZIP. The APK is debug-signed and tied to the current temporary tunnel host.

## Test evidence

### Verified on the Android 36 ARM64 emulator with the standalone APK

| Test | Result |
| --- | --- |
| Clean install, new app data | Pass |
| First launch, three-step onboarding | Pass |
| Customer login via HTTPS staging API | Pass |
| HttpOnly session cookie, SameSite=None, Secure | Pass |
| Dashboard and seeded loan/savings data | Pass |
| Loans, repayments, applications, KYC, profile | Pass |
| Savings & Goals planner | Pass |
| Calculator quote | Pass |
| Sandra AI chat and calculation | Pass |
| Session persistence after force-stop/relaunch | Pass |
| Expired session redirect | Pass |
| Logout and cookie-jar clearing | Pass |
| Biometric app lock + fingerprint unlock | Pass |
| Warm/cold deep link to `/portal/savings` | Pass |
| Android back navigation | Pass |
| Offline banner and recovery when network is restored | Pass |
| 320 dp / 412 dp responsive checks | Pass (same shared UI) |
| No `http://localhost:5180` API/ADB dependency | Pass |
| APK installable on emulator | Pass |

### Physical-device matrix — pending owner testing

| Test | Device result |
| --- | --- |
| Fresh install from Google Drive | **PENDING** |
| First launch and onboarding | **PENDING** |
| Login and logout | **PENDING** |
| Session persistence after reboot/background | **PENDING** |
| Expired session | **PENDING** |
| Dashboard loading | **PENDING** |
| Loan / application / repayment history | **PENDING** |
| Savings goal creation/editing | **PENDING** |
| AI conversations | **PENDING** |
| Fingerprint/face unlock | **PENDING** |
| Back navigation | **PENDING** |
| Deep links | **PENDING** |
| Network disconnection and recovery | **PENDING** |
| Background/reopen | **PENDING** |
| Different screen sizes | **PENDING** |

No physical-device result is marked as passed. The owner must complete this table on the target phone.

### Modules not present

This repository does **not** contain separate budget, income, or expense-tracking modules. The closest workflows are:

- Loans and applications
- Repayment schedules and transaction history
- Savings & Goals planning
- KYC and profile
- Sandra AI

Do not report budget/income/expense creation as tested; those screens do not exist.

## Offline strategy

Phase 1 is deliberately **read-only offline**:

- The compiled app shell is bundled and available without the API.
- No financial data is persisted to `localStorage` for offline viewing.
- The offline banner clearly marks loss of live connectivity.
- No offline loan, repayment, savings contribution or other financial write is allowed.
- Because offline transaction creation is disabled, there is no duplicate-posting or offline conflict path to reconcile yet.
- The branded recovery page remains packaged for shell-level failures.
- Safe write synchronization and conflict resolution must be designed and tested before enabling offline financial creation.

## Security trade-offs

Implemented:

- HTTPS-only staging API.
- HttpOnly, Secure, `SameSite=None` session cookie for the cross-origin bundled client.
- Third-party WebView cookies enabled only to support the cross-origin session; server permissions remain authoritative.
- Explicit session-bound CSRF token endpoint; Sanctum CSRF validation remains enabled.
- HTTP Basic Auth gate on the temporary tunnel.
- Separate staging database; no database port exposed.
- `allowBackup=false`, device-transfer exclusions, no cleartext release traffic.
- Native cookie flush and cookie-jar clearing on logout.
- Debug APK only; release R8/signing is a later gate.

Not yet implemented / not claimed:

- Play Integrity attestation (requires Google Cloud/Play Console credentials).
- Certificate pinning (requires the final production certificate chain and rotation plan).
- Root/tamper detection (bypassable; must not lock out legitimate users without a server-side risk decision).
- `FLAG_SECURE` screenshot protection (needs a product decision on which screens).
- Permanent named tunnel/domain and verified Android App Links.
- Physical-device validation.

The Basic Auth credential is embedded in the QA APK and must be treated as temporary, extractable test access. Share the APK only with intended testers. Use a named Cloudflare Tunnel with Access or a dedicated staging host for anything beyond immediate QA.

## Teardown

After QA:

```bash
kill "$(cat /tmp/budget-tunnel.pid)"
kill "$(cat /tmp/budget-staging.pid)"
```

Then stop the staging database or leave it isolated. Never point the staging environment at production data.
