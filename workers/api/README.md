# Budget S Cloudflare API

**Status: Phase 3 auth vertical slice.** Staging only. No financial endpoints,
no customer data, no production deployment.

## What is implemented

- `GET /health`, `GET /api/health`
- `GET /api/migration/status`
- `GET /sanctum/csrf-cookie` — creates an anonymous, session-bound CSRF cookie
- `GET /api/csrf-token` — returns the session token
- `POST /api/auth/login` — email/password, D1 session, CSRF, throttling
- `GET /api/auth/me` — Laravel-compatible user payload
- `POST /api/auth/logout` — deletes the session and clears cookies

Cookies and payloads match the React client contract:

- `budget-s-session` (HttpOnly, Secure, SameSite=Lax)
- `XSRF-TOKEN` (readable, validated via `X-XSRF-TOKEN`)
- `419` on CSRF mismatch, which the client already retries
- `422 { message, errors }` for validation failures
- `401 { message: "Unauthenticated." }` for missing sessions

**Deployed staging URL:** https://budget-s-api-auth-staging.easterntechexpo.workers.dev

## D1 schema

`migrations/0001_auth.sql` creates roles, permissions, role-permissions, branches,
users, customers, sessions, audit logs and D1-backed rate limits. `0002_reference.sql`
inserts reference roles, permissions and a branch. No financial tables exist in
this database.

## Seed staging users

Synthetic users only. Passwords are read from the environment and hashed with
PBKDF2-SHA256 before reaching SQL:

```bash
export CLOUDFLARE_ACCOUNT_ID=<active-account-id>
SEED_CUSTOMER_PASSWORD='...' SEED_STAFF_PASSWORD='...' ./scripts/seed-staging.sh
```

The script deletes and recreates the two demo users by email. It never inserts
real customer records.

## Test

```bash
npm install --legacy-peer-deps
npm test
```

Tests run against D1 in `@cloudflare/vitest-pool-workers` and cover CSRF
issuance, origin checks, missing/mismatched CSRF, login success and failure,
session restore, logout, audit logging, suspended accounts, two-factor refusal
and login throttling.

## Deliberate gaps

- Registration, password reset, email/phone verification, WebAuthn and real
  two-factor are **not implemented**. A two-factor account receives `501`, never
  a bypass.
- Financial endpoints are not implemented. D1 financial writes remain unapproved.
- The Worker is **not wired to the static frontend**. The live Cloudflare
  frontend still uses the temporary Laravel bridge documented in
  `docs/CLOUDFLARE_EDGE_BRIDGE.md`.
- Staging users use PBKDF2. Laravel bcrypt hashes are supported at verification
  time but are CPU-expensive in Workers; review before production traffic.
- Rate limiting is a D1 fixed window, not a distributed token bucket.
- Production config has no D1 binding and is not deployable as an auth service.

## Deploy staging

```bash
npx wrangler d1 migrations apply budget-s-auth-staging --remote
npx wrangler deploy --env staging
```

## Safety

- No production data, DNS, route or paid resource.
- No secrets in source; worker secrets are not required for this slice.
- The dev D1 database contains only synthetic demo users.
