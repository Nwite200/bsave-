# Security

## Controls implemented

- Sanctum session auth, CSRF, secure session cookies in production, rate-limited login/recovery/AI, password hashing.
- Optional 2FA challenge using hashed, expiring codes with attempt limits; staff MFA flag.
- WebAuthn/passkey biometrics for customers and staff. Private keys remain in the device secure enclave; only public keys, credential IDs and counters are stored. Ceremony tokens are HMAC-signed, expire after two minutes and are single-use. Staff and customer portals are role-separated. Separate staff login gateway with audit logging.
- Role and granular permission checks server-side; admin route group; customer middleware; query-level isolation.
- Private document storage on the local disk outside the web root; streamed downloads with ownership/permission checks.
- BVN/NIN only last-4 and hashes; no raw fingerprint or facial templates; no sensitive values in AI context.
- Security headers (nosniff, frame, referrer, permissions, COOP, HSTS when HTTPS).
- Validation on all writes; Eloquent parameter binding; escaped React output; upload MIME/size limits.
- Immutable ledger/payment records, reversal entries, idempotency, DB transactions and row locks.
- Audit logs for auth, KYC, applications, payments, deposits, staff, settings and regulatory actions.
- AI access is tool-based, permission-gated, masked and refuses sensitive transactions. Sensitive refusals and consented lead capture are recorded in AI action logs. Customer context is isolated per authenticated account.

## Secrets and production hardening

- `.env` is gitignored. `COMPLIANCE_GATE_KEY` must live in the server secret manager; without it live lending cannot activate.
- Rotate demo passwords immediately outside the simulation environment. Disable demo seeders in production.
- Enable HTTPS, secure cookies (`SESSION_SECURE_COOKIE=true`), trusted proxies, Redis cache/queue and a real mailer.
- Use an object-storage bucket with private ACL and server-side encryption; add malware scanning for uploads.
- Put the API behind WAF/rate limiting and restrict database/Redis access to private networks.
- Back up PostgreSQL daily with tested restores and encrypt backups. Retain audit/financial records according to law.
- Review NDPA 2023/NDPC, FCCPC digital lending, CBN BVN access, state money-lending and payment-provider requirements with counsel.

## Residual risks / not yet done

- No antivirus scanning, email deliverability hardening, DDoS/WAF, VAPT, SIEM export or external penetration test yet.
- Provider integrations are disabled; credentials and eligibility are required.
- Production MFA should move to TOTP/WebAuthn; email codes are a Phase 1 control.
- Document retention and deletion automation need legal sign-off.
