# Budget S Android

The Android app is a native Capacitor 8 shell around the existing Budget S React application. It reuses the same Laravel API, session authentication, permissions, ledger and customer records. There is no second database and no duplicated financial logic.

## What was added

- Native Android project at `frontend/android` (`ng.budgets.app`).
- Android 12+ splash-screen theme plus density-specific splash artwork for light and dark mode.
- Branded animated launch screen with the original Budget S logo, gold growth arrow, emerald glow, gold shimmer and the line **“Plan Better. Save Smarter. Grow Financially.”**
- First-launch onboarding for new visitors.
- Smart post-launch routing for new, logged-out, authenticated and expired-session users.
- Native back-button handling, custom-scheme and HTTPS deep links, including cold-start deep-link restore.
- Optional fingerprint/face app lock using AndroidX Biometric, re-engaging after backgrounding.
- Offline banner and a bundled recovery page for a failed first load.
- Session hardening: cookie flush on pause, auth-race protection and request timeouts.
- SystemBars status-bar styling for visible icons on the light Budget S surface.
- Hardened Android manifest: backups disabled, cleartext restricted, no mixed content.
- Release guard that refuses to build a release against a non-HTTPS web origin.

Full runtime evidence and the issue register are in **[ANDROID_QA_REPORT.md](ANDROID_QA_REPORT.md)**. The standalone, HTTPS-staging QA APK is documented in **[ANDROID_STAGING_QA.md](ANDROID_STAGING_QA.md)**.

## Architecture decision

The shell loads the live Budget S web origin inside the Capacitor WebView. This keeps the tested Sanctum session, CSRF protection, API and financial logic exactly as they are.

For local development the origin is `http://localhost:5180` reached through `adb reverse`. That keeps the WebView origin and Laravel’s session cookie domain aligned. Do **not** use `http://10.0.2.2:5180` for authenticated testing: the `localhost` session cookie will not be stored for the `10.0.2.2` host.

## Deployment modes

1. **Bundled standalone (QA/release):** no `CAP_SERVER_URL`; `dist` is packaged and loaded from Capacitor's secure local origin. The API base is built with `VITE_API_BASE_URL` (for example `https://<staging-host>/api`). This mode has no localhost API or ADB dependency on the device.
2. **Live-reload development:** set `CAP_SERVER_URL=http://localhost:5180` and use `adb reverse`. This is for local development only and must never ship.

The standalone staging build uses a separate database, a protected Cloudflare tunnel, cross-origin Sanctum sessions with `SameSite=None`, an explicit CSRF-token endpoint, and third-party cookies enabled in the WebView. See **[ANDROID_STAGING_QA.md](ANDROID_STAGING_QA.md)**.

For a signed release, point the bundled app at the production HTTPS API with `VITE_API_BASE_URL`; do not use `CAP_SERVER_URL` or cleartext.

## Launch sequence

| Time | Experience |
| --- | --- |
| 0 ms | Android system splash (brand background, Budget S launcher icon). Android 12+ uses `windowSplashScreen*`; older versions use the generated portrait/landscape bitmaps. |
| ~380 ms | Animated reveal begins underneath the native splash. |
| ~460 ms | Capacitor splash hands over to the web layer. |
| ~460–1,970 ms | Animated reveal: logo, gold upward arrow, emerald glow, gold shimmer, brand line. |
| ~1,970–2,320 ms | Smooth fade out. |
| Next | A native boot cover keeps the public homepage from flashing while auth resolves. Then: first launch shows the three-step welcome; returning logged-out users see secure login; authenticated users go to the portal or admin dashboard. |

The full reveal runs only on a full application load. It is not replayed on internal React Router navigation. The login screen, portal and admin still use the lightweight contextual loaders for real work.

On Android the reveal starts after the native splash so the logo animation is not hidden behind it. Reduced-motion users see the static lockup rather than movement.

## Smart routing

- **New visitor:** `bs_native_onboarded` is absent, so the three-step welcome is shown. Skip or finish stores the flag.
- **Logged-out returning user:** straight to `/login?native=1`.
- **Authenticated customer:** `/portal`.
- **Authenticated staff/admin:** `/admin`.
- **Expired session:** `/auth/me` returns unauthorised, the user is treated as logged out, and protected routes redirect to login with a safe `next` path.
- **Deep link:** the requested internal path wins over the default launch route, including a cold start via `App.getLaunchUrl()`. Protected paths still pass through `RequireAuth`.
- **Boot cover:** shown until the session, onboarding preference and initial route have resolved.

## Native features

### Back button

- On `/`, `/login`, `/staff/login`, `/portal` or `/admin`, back exits the app.
- Otherwise it uses WebView history when available.
- If there is no history, it returns to the role-appropriate dashboard (or the public home when logged out).
- While onboarding is open, back dismisses onboarding to the login screen rather than closing the app.
- Verified: nested portal page → dashboard → Android launcher.

### Deep links

Supported forms:

- `budgets://open/portal`
- `budgets://open/loans/personal`
- `https://budgets.ng/portal`
- `https://www.budgets.ng/portal`

The URL parser uses the pathname plus query and hash, validates that it starts with `/`, and only navigates internally. Replace `budgets.ng` in `AndroidManifest.xml` with the real production host before enabling App Links.

Test on a device or emulator:

```bash
adb shell am start -a android.intent.action.VIEW -d "budgets://open/portal"
```

For verified HTTPS App Links, publish `https://<host>/.well-known/assetlinks.json` with the release signing certificate SHA-256 and change `android:autoVerify="true"`.

### Biometric app lock

`@aparajita/capacitor-biometric-auth` provides fingerprint, face and device-credential authentication.

- The lock is opt-in from the customer security settings.
- Only the preference flag `bs_native_biometric_lock` is stored. No key material or biometric data is stored by Budget S.
- Authentication uses the Android system prompt, with device PIN/pattern/password as the allowed fallback.
- The lock re-engages after 10 seconds in the background; the system prompt itself is excluded from that timer so a successful unlock cannot loop.
- Disabling the lock requires the same biometric/device confirmation as using it.
- If biometrics are removed after enrollment, the app still locks the session and offers sign-out rather than silently bypassing the lock.
- The lock is a local convenience control. It does not replace the server session or backend permissions.
- Verified with an enrolled emulator fingerprint: prompt shown, fingerprint accepted, app unlocked; unavailable-biometrics fallback also verified.

### Offline handling

- The app shows an offline banner as soon as connectivity is lost and clears it on reconnection.
- Axios failures continue to surface real errors; fake success is never shown. Requests time out instead of hanging indefinitely.
- If the first page load cannot reach the server, Capacitor displays `offline.html`, generated at build time with the configured origin. The page offers a retry button and retries automatically when the device reports that it is online.
- Verified by dropping the WebView network, removing the `adb reverse` tunnel for a cold load, restoring it, and tapping **Try again**.

## Security controls

- Authentication remains a server-side Sanctum HttpOnly session cookie. Auth tokens are not written to Android preferences or `localStorage`.
- `MainActivity.onPause()` flushes WebView cookies so process death cannot discard the session.
- Auth state uses a version guard: a stale `/auth/me` 401 cannot overwrite a newer login.
- Native logout clears the WebView cookie jar, so an offline logout cannot be undone by reconnecting.
- The only native preference values are the onboarding flag and biometric-lock flag.
- `android:allowBackup="false"` and `data_extraction_rules.xml` exclude app data from cloud backup and device transfer.
- `android:usesCleartextTraffic="false"`; the debug-only `network_security_config.xml` overlay permits cleartext only for `localhost` and `10.0.2.2`. The release resource has no cleartext exceptions.
- `android:allowMixedContent="false"`.
- No new Android permissions beyond `INTERNET`, `USE_BIOMETRIC` and the legacy `USE_FINGERPRINT`.
- Password, CSRF, RBAC, permission checks and customer isolation remain enforced by the Laravel API.
- Sensitive financial actions still cannot be performed by the AI; the native shell does not add any privileged endpoints.
- Backend production headers add CSP, HSTS on HTTPS, COOP, CORP, nosniff, frame and referrer controls.
- `verifyReleaseServerUrl` is wired into `preReleaseBuild` and fails unless `CAP_SERVER_URL` is HTTPS with cleartext disabled.
- Runtime permissions verified: `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT` only.

## Build

### Prerequisites

- Node.js 22+ (Capacitor 8 requires Node 22).
- JDK 21.
- Android SDK with platform 36 and build-tools 36.0.0.
- `adb` from platform-tools.

This workspace used:

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
```

### Standalone QA APK

```bash
cd frontend
unset CAP_SERVER_URL
VITE_API_BASE_URL="https://<staging-host>/api" \
VITE_STAGING_AUTH="<temporary-basic-auth-base64>" \
npm run build
npx cap sync android
cd android
./gradlew clean assembleDebug
```

This produces a bundled APK that does not use `localhost:5180` or `adb reverse`. The API is reached over HTTPS. Do not commit `dist`, the APK, the Basic Auth value or `.env.staging`. Full staging setup, tunnel verification and transfer steps are in **[ANDROID_STAGING_QA.md](ANDROID_STAGING_QA.md)**.

### Live-reload debug APK

```bash
cd frontend
npm install
CAP_SERVER_URL=http://localhost:5180 npm run android:sync

cd android
./gradlew clean assembleDebug
```

Use `clean` after regenerating splash/icon assets so stale density resources are not carried into the APK.

Output:

```
frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

Current build metadata:

| Field | Value |
| --- | --- |
| Package | `ng.budgets.app` |
| Version | `1.0` (`versionCode 1`) |
| Min SDK | 24 |
| Target / compile SDK | 36 |
| APK size | 13,463,519 bytes (12.8 MiB; standalone QA build) |
| Built | July 2026 build environment |
| Signature | Android debug certificate |
| Permissions | `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT` |

The debug APK is a development artifact and is not suitable for distribution. It has been installed and exercised on an Android 36 ARM64 emulator; see the QA report for the runtime matrix.

### Install a live-reload build on an emulator

```bash
# Start the API and web app
cd backend && php artisan serve --host=127.0.0.1 --port=8000
cd frontend && npm run dev -- --host 0.0.0.0 --port 5180 --strictPort

# Forward the dev server into the device
adb reverse tcp:5180 tcp:5180

# Install
adb install -r frontend/android/app/build/outputs/apk/debug/app-debug.apk

# Launch
adb shell am start -n ng.budgets.app/.MainActivity
```

If using an emulator without `adb reverse`, `10.0.2.2` reaches the host but session cookies will not work reliably. Prefer `adb reverse`.

### Install the standalone QA APK

No server, Vite or `adb reverse` is needed on the device. Transfer the APK and install it directly:

```bash
adb install -r frontend/android/app/build/outputs/apk/debug/app-debug.apk
# or open the APK on the phone after enabling Install unknown apps
```

### Preview the onboarding without an Android device

```bash
npm run dev -- --port 5180
# open:
http://localhost:5180/?nointro=1&native-preview=onboarding
```

This preview is enabled only in Vite development mode.

### Automated mobile QA

```bash
cd frontend
npm run qa:android
```

Runs the shared web layer at Android viewports: public pages, customer/admin sessions, cookie attributes, reload persistence, expiry, the delayed-session login race, financial pages, calculator, onboarding, offline recovery and accessibility observations. Backend tests remain `cd backend && php artisan test`.

## Signed release APK/AAB

Do **not** publish to Google Play without explicit approval.

1. Create a release keystore outside the repository:

```bash
keytool -genkeypair -v \
  -keystore "$HOME/budget-s-release.keystore" \
  -alias budget-s \
  -keyalg RSA -keysize 4096 -validity 10000
```

2. Create `frontend/android/keystore.properties` (already ignored by git):

```properties
storeFile=/Users/you/budget-s-release.keystore
storePassword=...
keyAlias=budget-s
keyPassword=...
```

3. Add a guarded release signing config to `frontend/android/app/build.gradle`:

```gradle
def keystoreProperties = new Properties()
def keystorePropertiesFile = rootProject.file("keystore.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

android {
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {
        release {
            if (keystorePropertiesFile.exists()) {
                signingConfig signingConfigs.release
            }
            minifyEnabled true
            shrinkResources true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }
}
```

4. Build against the production HTTPS origin:

```bash
cd frontend
CAP_SERVER_URL=https://your-production-origin.example npm run android:sync
cd android
./gradlew assembleRelease bundleRelease
```

Outputs:

```
frontend/android/app/build/outputs/apk/release/app-release.apk
frontend/android/app/build/outputs/bundle/release/app-release.aab
```

5. Verify the signature and package before distribution:

```bash
$ANDROID_HOME/build-tools/36.0.0/apksigner verify --print-certs \
  frontend/android/app/build/outputs/apk/release/app-release.apk
```

6. Bump `versionCode` and `versionName` in `app/build.gradle` for every store upload. Keep the keystore and passwords in a secret manager; losing them blocks future updates.

## Testing performed

### Visual references

- `docs/previews/android-splash.png` — native splash card.
- `docs/previews/android-onboarding-1.png` — first-launch welcome.
- `docs/previews/android-offline.png` — first-load recovery page.

### Verified in this environment

- `npm run build` — TypeScript and Vite production build pass.
- `npx cap sync android` — four Capacitor plugins registered after removing the legacy status-bar plugin.
- Standalone QA build: bundled assets at `https://localhost`, remote HTTPS staging API, no ADB reverse; verified login, dashboard, AI, session restore, deep links and offline banner on the emulator.
- `./gradlew clean assembleDebug` — **BUILD SUCCESSFUL** and installed on the emulator.
- `aapt2 dump badging` — package, label, target SDK, permissions and launchable activity verified.
- `apksigner verify` — debug signature verified.
- APK contents — `assets/public/offline.html` and the compiled web app are packaged.
- Merged manifest — backup disabled, data-extraction rules present, cleartext disabled, network security config present, deep-link filters present, `adjustResize` set.
- Debug resource overlay — cleartext permitted only for `localhost` and `10.0.2.2`; the main/release resource contains only the deny-all base config.
- Offline recovery page rendered at 390×844 in Chromium with zero JavaScript errors.
- All three onboarding slides rendered at 390×844 through the development preview with zero JavaScript errors.
- Backend security-header tests: 3 tests covering baseline headers, production CSP/HSTS and absence of HSTS over plain HTTP; cross-origin CSRF-token tests bring the backend suite to **27 tests, 129 assertions**.
- Standalone HTTPS staging: protected tunnel, CORS, `SameSite=None` secure session cookie, CSRF token, login, `/auth/me` and AI verified; APK built, installed and exercised on the Android 36 emulator.
- `npm run qa:android` — **PASS**. Public pages at 320/360/390/412/768 dp, customer/admin sessions, cookie attributes, persistence, expiry, login race, financial screens, calculator, onboarding and offline page.
- Emulator runtime: onboarding, cold/warm launch, session restore after force-stop, logout, expired session, biometric success and fallback, resume lock, warm/cold deep links, HTTPS deep link, back navigation, offline banner, first-load offline/retry, permissions, 320/412 dp responsiveness.
- `./gradlew verifyReleaseServerUrl` — correctly fails on the localhost config and is wired into `preReleaseBuild`.

### Remaining runtime work

The emulator matrix passed, but a **physical-device pass is still required** before any production claim:

- Low/mid-range hardware performance, cold/warm timings and animation smoothness.
- Android 12/13/14/15/16 devices, different densities and gesture navigation.
- Real fingerprint/face sensors, lockout/cancel and device-credential fallback.
- Verified HTTPS App Links after publishing `assetlinks.json` (the current filters use `autoVerify="false"`).
- Release-mode R8/minify build and install.
- Dark-mode product decision, screenshot protection and Play Integrity.

The debug APK is device-tested on the emulator only; do not describe it as production-ready.

## Known limitations

- The shell loads the live web origin, so the first launch requires network access. The bundled offline page handles a failed first load, but this is not a full offline-first app.
- HTTPS App Links require the production host and `assetlinks.json`; the custom `budgets://open` scheme works without that file. Cold and warm custom-scheme links were verified on the emulator.
- No push notifications, Play Integrity attestation, certificate pinning, root/tamper detection or screenshot blocking (`FLAG_SECURE`) yet.
- The standalone QA APK currently depends on a temporary Cloudflare Quick Tunnel and the Mac running the staging server. A named tunnel or cloud staging host is required for a stable endpoint.
- Physical-device QA is pending; only emulator runtime evidence exists.
- Release R8/minify is not enabled or tested yet.
- Release signing has not been generated; it requires the owner’s keystore and approval.
- No Play Store deployment has been performed.

## Recommended next steps

1. Run the same matrix on physical Android 12–16 hardware.
2. Decide whether to keep the live-origin shell or bundle the SPA plus a same-origin API for offline-first startup.
3. Add Play Integrity, certificate pinning and a `FLAG_SECURE` decision for sensitive screens.
4. Publish `assetlinks.json`, replace the placeholder host if needed, and enable verified HTTPS App Links.
5. Enable and test release R8/minify, generate the release keystore, sign the AAB, run a device install, and complete store listing/compliance review only after explicit approval.
