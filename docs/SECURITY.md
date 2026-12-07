# Security

## Controls implemented

- Sanctum session auth, CSRF, secure session cookies in production, rate-limited login/recovery/AI, password hashing.
- Optional 2FA challenge using hashed, expiring codes with attempt limits; staff MFA flag.
- WebAuthn/passkey biometrics for customers and staff. Private keys remain in the device secure enclave; only public keys, credential IDs and counters are stored. Ceremony tokens are HMAC-signed, expire after two minutes and are single-use. Staff and customer portals are role-separated. Separate staff login gateway with audit logging.
- Role and granular permission checks server-side; admin route group; customer middleware; query-level isolation.
- Private document storage on the local disk outside the web root; streamed downloads with ownership/permission checks.
- BVN/NIN only last-4 and hashes; no raw fingerprint or facial templates; no sensitive values in AI context.
- Security headers (nosniff, frame, referrer, permissions, COOP, CORP, HSTS when HTTPS). Production additionally sends a restrictive Content-Security-Policy (`default-src 'self'`, no objects, no framing by third parties).
- Validation on all writes; Eloquent parameter binding; escaped React output; upload MIME/size limits.
- Immutable ledger/payment records, reversal entries, idempotency, DB transactions and row locks.
- Audit logs for auth, KYC, applications, payments, deposits, staff, settings and regulatory actions.
- AI access is tool-based, permission-gated, masked and refuses sensitive transactions. Sensitive refusals and consented lead capture are recorded in AI action logs. Customer context is isolated per authenticated account.

## Android hardening

- The native shell reuses the same Sanctum HttpOnly session cookie; authentication tokens are not written to Android preferences or web storage.
- The only native preference values are the onboarding flag and the biometric-lock flag. No biometric template or private key is stored by Budget S.
- `android:allowBackup="false"` plus `data_extraction_rules.xml` exclude app data from cloud backup and device transfer.
- `android:usesCleartextTraffic="false"`. A debug-only resource overlay permits cleartext solely for `localhost`/`10.0.2.2`; the release resource has no cleartext exceptions. Release builds must use an HTTPS origin.
- `allowMixedContent` is disabled. Permissions are limited to internet and biometric use.
- Biometric app lock is a local convenience control; server authentication, CSRF, RBAC and customer isolation remain authoritative.
- Deep links are parsed to internal paths only. Sensitive actions still require an authenticated session and the normal backend permissions.
- Custom-scheme links can be invoked by other apps. They cannot bypass authentication or authorise money movement.
- Production CSP/HSTS is served by Laravel. The Android WebView does not weaken it.

## Secrets and production hardening

- `.env` is gitignored. `COMPLIANCE_GATE_KEY` must live in the server secret manager; without it live lending cannot activate.
- Rotate demo passwords immediately outside the simulation environment. Disable demo seeders in production.
- Enable HTTPS, secure cookies (`SESSION_SECURE_COOKIE=true`), `SESSION_HTTP_ONLY=true`, `SESSION_SAME_SITE=lax`, trusted proxies, Redis cache/queue and a real mailer.
- Set `CORS_ALLOWED_ORIGINS` and `SANCTUM_STATEFUL_DOMAINS` to the production web origin only. Do not ship the localhost development list.
- For Android release, set `CAP_SERVER_URL` to the HTTPS production origin, keep cleartext disabled, publish `assetlinks.json` before enabling verified App Links, and sign with a keystore held in a secret manager.
- Use an object-storage bucket with private ACL and server-side encryption; add malware scanning for uploads.
- Put the API behind WAF/rate limiting and restrict database/Redis access to private networks.
- Back up PostgreSQL daily with tested restores and encrypt backups. Retain audit/financial records according to law.
- Review NDPA 2023/NDPC, FCCPC digital lending, CBN BVN access, state money-lending and payment-provider requirements with counsel.

## Residual risks / not yet done

- No antivirus scanning, email deliverability hardening, DDoS/WAF, VAPT, SIEM export or external penetration test yet.
- Android runtime hardening still needs Play Integrity, optional `FLAG_SECURE` for sensitive screens, certificate pinning and a device/emulator runtime pass.
- Provider integrations are disabled; credentials and eligibility are required.
- Production MFA should move to TOTP/WebAuthn; email codes are a Phase 1 control.
- Document retention and deletion automation need legal sign-off.
