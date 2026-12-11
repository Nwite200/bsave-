# Budget S Cloudflare staging

This directory is the Cloudflare-native staging foundation. It is **not** the
production app. The Laravel reference application remains live until the full
migration passes verification.

## Resources

```text
Worker        bsave-cloudflare-staging
URL           https://bsave-cloudflare-staging.easterntechexpo.workers.dev
D1            bsave-cloudflare-staging
DO class      LedgerDO (SQLite, NGN)
R2            bsave-documents-staging
Queue         bsave-events-staging
DLQ           bsave-events-dlq
Cron          */5 * * * *
```

## Deploy

```bash
npx wrangler deploy --config cloudflare/wrangler.jsonc
```

## D1 migrations

```bash
npx wrangler d1 migrations apply bsave-cloudflare-staging --remote --config cloudflare/wrangler.jsonc
```

## Ledger smoke test

```bash
STAGING_TOKEN="$(cat /tmp/bsave-staging-token)" \
  node cloudflare/test/ledger-smoke.mjs
```

The token is a Worker secret and is not stored in Git. For local development,
copy `cloudflare/.dev.vars.example` to `cloudflare/.dev.vars` and use a local
token.

## Data export

```bash
python3 cloudflare/scripts/export-sqlite.py --output /tmp/bsave-staging-data.sql
npx wrangler d1 execute bsave-cloudflare-staging --remote \
  --config cloudflare/wrangler.jsonc --file /tmp/bsave-staging-data.sql
```

The export excludes sessions, tokens, password resets, webhook payloads and
audit/communication logs. Current records are demo/test data and are marked
`is_demo = 1`.

## Ledger API

All ledger routes require `x-staging-token`.

```text
POST /api/ledger/accounts
GET  /api/ledger/accounts
GET  /api/ledger/accounts/:id/balance
POST /api/ledger/post
POST /api/ledger/transfer
POST /api/ledger/reverse
GET  /api/ledger/trial-balance
GET  /api/ledger/entries/:id
```

Amounts are **integer kobo**. No floating point is accepted.

## What is not here yet

- Worker auth/session/RBAC
- customer/loan/savings/banking APIs
- ALATPay/Wema Worker adapters
- admin/staff APIs
- website/portal/Android API cutover
- full data/document migration and reconciliation
- Cloudflare Access and production monitoring

See `docs/CLOUDFLARE_MIGRATION_STATUS.md`.
