# Frontend separation and deployment

## Production hostnames

| Experience | Hostname | Frontend output | Worker |
|---|---|---|---|
| Public website | https://budgetsavebank.com | `frontend/dist/website` | `bsave` |
| Public website (www) | https://www.budgetsavebank.com | `frontend/dist/website` | `bsave` |
| Staff portal | https://portal.budgetsavebank.com | `frontend/dist/portal` | `bsave-portal` |
| Laravel API | https://api.budgetsavebank.com/api | Laravel | `bsave` API proxy |
| Android customer app | APK / `ng.budgets.app` | `frontend/dist/customer` | Capacitor bundle |

TLS is active on all three web hostnames. The hostnames are Worker custom domains managed by Cloudflare.

## Independent builds

```bash
# Public website
npm run build:website      # dist/website

# Staff portal
npm run build:portal       # dist/portal

# Android customer app
VITE_API_BASE_URL=https://api.budgetsavebank.com/api npm run build:customer
# dist/customer

# All three
npm run build:all
```

The staff portal is built from `src/app/PortalApp.tsx`; its login is `src/pages/auth/StaffLogin.tsx`.
The customer app is built from `src/app/CustomerApp.tsx`; it contains no staff or public marketing routes.
The public site is built from `src/app/WebsiteApp.tsx`; it reuses the existing public pages.

## Android

```bash
npm run android:sync
cd android
JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home \
ANDROID_HOME=$HOME/Library/Android/sdk \
./gradlew assembleDebug     # QA APK
./gradlew assembleRelease   # release-signed APK
```

- Package ID: `ng.budgets.app`
- Capacitor `webDir`: `dist/customer`
- Release keystore is configured locally in `android/keystore.properties` (gitignored). Keep the keystore and password backed up.
- Current published release: v2.4 / code 38 / `Budget Save`.

## Cloudflare

Worker configurations:

- `wrangler.jsonc` — `bsave`, website assets + `/api` proxy + APK download route.
- `wrangler.portal.jsonc` — `bsave-portal`, portal assets + `/api` proxy.
- `wrangler.website.jsonc` — alternative website-only Worker.
- `workers/edge/src/index.ts` — static assets and Laravel proxy.

Custom domains:

```text
budgetsavebank.com        -> bsave
www.budgetsavebank.com    -> bsave
api.budgetsavebank.com    -> bsave
portal.budgetsavebank.com -> bsave-portal
```

## Current operational status

- Public website, portal and API hostnames return 200.
- Customer APK download: `https://budgetsavebank.com/BudgetS-Bank-QA.apk`.
- Backend tests: 49 passed.
- Cloudflare Access is **not configured** on the portal.
- API upstream is still a temporary Cloudflare Quick Tunnel. A stable Laravel host is required before this is production-complete.
- Physical Android device login remains to be verified.

## Stable API requirements

The Worker proxies `/api` to `LARAVEL_STAGING_ORIGIN`. Replace the tunnel with a stable HTTPS Laravel deployment, then update the Worker secret for both `bsave` and `bsave-portal`:

```bash
wrangler secret put LARAVEL_STAGING_ORIGIN
wrangler secret put STAGING_BASIC_AUTH
```

Production backend environment must include the confirmed origins in CORS and Sanctum stateful domains.

## Portal protection

Configure Cloudflare Access for `portal.budgetsavebank.com` with a self-hosted application and an allow policy for staff identities/emails. Laravel staff authentication remains the application-level control.
