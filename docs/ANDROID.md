# Budget S Android

The Android app is a native Capacitor 8 shell around the existing Budget S React application. It reuses the same Laravel API, session authentication, permissions, ledger and customer records. There is no second database and no duplicated financial logic.

## What was added

- Native Android project at `frontend/android` (`ng.budgets.app`).
- Android 12+ splash-screen theme plus density-specific splash artwork for light and dark mode.
- Branded animated launch screen with the original Budget S logo, gold growth arrow, emerald glow, gold shimmer and the line **“Plan Better. Save Smarter. Grow Financially.”**
- First-launch onboarding for new visitors.
- Smart post-launch routing for new, logged-out, authenticated and expired-session users.
- Native back-button handling, custom-scheme and HTTPS deep links.
- Optional fingerprint/face app lock using AndroidX Biometric.
- Offline banner and a bundled recovery page for a failed first load.
- Hardened Android manifest: backups disabled, cleartext restricted, no mixed content.

## Architecture decision

The shell loads the live Budget S web origin inside the Capacitor WebView. This keeps the tested Sanctum session, CSRF protection, API and financial logic exactly as they are.

For local development the origin is `http://localhost:5180` reached through `adb reverse`. That keeps the WebView origin and Laravel’s session cookie domain aligned. Do **not** use `http://10.0.2.2:5180` for authenticated testing: the `localhost` session cookie will not be stored for the `10.0.2.2` host.

For a signed release, point the shell at the production HTTPS origin with `CAP_SERVER_URL`. The release build should not use a localhost URL or cleartext.

## Launch sequence

| Time | Experience |
| --- | --- |
| 0 ms | Android system splash (brand background, Budget S launcher icon). Android 12+ uses `windowSplashScreen*`; older versions use the generated portrait/landscape bitmaps. |
| ~380 ms | Animated reveal begins underneath the native splash. |
| ~460 ms | Capacitor splash hands over to the web layer. |
| ~460–1,970 ms | Animated reveal: logo, gold upward arrow, emerald glow, gold shimmer, brand line. |
| ~1,970–2,320 ms | Smooth fade out. |
| Next | First launch: three-step welcome. Returning logged-out user: secure login. Authenticated user: portal or admin dashboard. |

The full reveal runs only on a full application load. It is not replayed on internal React Router navigation. The login screen, portal and admin still use the lightweight contextual loaders for real work.

On Android the reveal starts after the native splash so the logo animation is not hidden behind it. Reduced-motion users see the static lockup rather than movement.

## Smart routing

- **New visitor:** `bs_native_onboarded` is absent, so the three-step welcome is shown. Skip or finish stores the flag.
- **Logged-out returning user:** straight to `/login?native=1`.
- **Authenticated customer:** `/portal`.
- **Authenticated staff/admin:** `/admin`.
- **Expired session:** `/auth/me` returns unauthorised, the user is treated as logged out, and protected routes redirect to login with a safe `next` path.
- **Deep link:** the requested internal path wins over the default launch route. Protected paths still pass through `RequireAuth`.

## Native features

### Back button

- On `/`, `/login` or `/staff/login`, back exits the app.
- Otherwise it uses WebView history when available.
- If there is no history, it returns to `/`.
- While onboarding is open, back dismisses onboarding to the login screen rather than closing the app.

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
- The lock is a local convenience control. It does not replace the server session or backend permissions.
- When biometrics are unavailable, the setting is disabled and password login remains available.

### Offline handling

- The app shows an offline banner as soon as connectivity is lost.
- Axios failures continue to surface real errors; fake success is never shown.
- If the first page load cannot reach the server, Capacitor displays `offline.html`, generated at build time with the configured origin. The page offers a retry button and retries automatically when the device reports that it is online.

## Security controls

- Authentication remains a server-side Sanctum HttpOnly session cookie. Auth tokens are not written to Android preferences or `localStorage`.
- The only native preference values are the onboarding flag and biometric-lock flag.
- `android:allowBackup="false"` and `data_extraction_rules.xml` exclude app data from cloud backup and device transfer.
- `android:usesCleartextTraffic="false"`; the debug-only `network_security_config.xml` overlay permits cleartext only for `localhost` and `10.0.2.2`. The release resource has no cleartext exceptions.
- `android:allowMixedContent="false"`.
- No new Android permissions beyond `INTERNET`, `USE_BIOMETRIC` and the legacy `USE_FINGERPRINT`.
- Password, CSRF, RBAC, permission checks and customer isolation remain enforced by the Laravel API.
- Sensitive financial actions still cannot be performed by the AI; the native shell does not add any privileged endpoints.
- Backend production headers add CSP, HSTS on HTTPS, COOP, CORP, nosniff, frame and referrer controls.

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

### Debug APK

```bash
cd frontend
npm install
npm run android:sync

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
| APK size | 13,469,433 bytes (12.8 MiB) |
| Built | July 2026 build environment |
| Signature | Android debug certificate |
| Permissions | `INTERNET`, `USE_BIOMETRIC`, `USE_FINGERPRINT` |

The debug APK is a development artifact and is not suitable for distribution.

### Install on a device or emulator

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

### Preview the onboarding without an Android device

```bash
npm run dev -- --port 5180
# open:
http://localhost:5180/?nointro=1&native-preview=onboarding
```

This preview is enabled only in Vite development mode.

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
- `npx cap sync android` — five Capacitor plugins registered.
- `./gradlew assembleDebug` — **BUILD SUCCESSFUL**.
- `aapt2 dump badging` — package, label, target SDK, permissions and launchable activity verified.
- `apksigner verify` — debug signature verified.
- APK contents — `assets/public/offline.html` and the compiled web app are packaged.
- Merged manifest — backup disabled, data-extraction rules present, cleartext disabled, network security config present, deep-link filters present, `adjustResize` set.
- Debug resource overlay — cleartext permitted only for `localhost` and `10.0.2.2`; the main/release resource contains only the deny-all base config.
- Offline recovery page rendered at 390×844 in Chromium with zero JavaScript errors.
- All three onboarding slides rendered at 390×844 through the development preview with zero JavaScript errors.
- Backend security-header tests: 3 tests covering baseline headers, production CSP/HSTS and absence of HSTS over plain HTTP.

### Not verified at runtime

No usable Android emulator image or physical device was available in this environment. The installed SDK contained no system image (`system-images/android-37.0/...` was empty), and no AVD or `adb` device was present. Therefore the following still require a device pass:

- Cold launch and warm launch timing.
- Login/logout and cookie persistence inside the Android WebView.
- Session restoration after process death.
- Fingerprint/face prompt and cancellation.
- Deep-link launch from another app.
- Hardware/gesture back navigation.
- Offline transition while the app is open.
- Animation smoothness on low-end hardware and with system reduced-motion enabled.
- Different screen sizes, densities, Android 12–16 and dark mode.

The debug APK must not be described as device-tested until those checks are completed.

## Known limitations

- The shell loads the live web origin, so the first launch requires network access. The bundled offline page handles a failed first load, but this is not a full offline-first app.
- HTTPS App Links require the production host and `assetlinks.json`; the custom `budgets://open` scheme works without that file.
- No push notifications, Play Integrity attestation, certificate pinning, root/tamper detection or screenshot blocking (`FLAG_SECURE`) yet.
- Release signing has not been generated; it requires the owner’s keystore and approval.
- No Play Store deployment has been performed.

## Recommended next steps

1. Create an AVD from a current Google APIs ARM image and run the runtime test matrix above.
2. Decide whether to keep the live-origin shell or bundle the SPA plus a same-origin API for offline-first startup.
3. Add Play Integrity and optional `FLAG_SECURE` for sensitive screens before production.
4. Publish `assetlinks.json` and enable verified HTTPS App Links.
5. Generate the release keystore, sign the AAB, run a device install, and complete store listing/compliance review only after approval.
