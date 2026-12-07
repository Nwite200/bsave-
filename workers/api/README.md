# Budget S Cloudflare API — Phase 1 skeleton

This is a **non-financial infrastructure smoke test**, not the production Budget S API.

It exists to validate the Cloudflare Workers project, environment configuration, type generation and deployment path. It exposes only `/health`, `/api/health` and `/api/migration/status`.

**Deployed staging URL:** https://budget-s-api-staging.blisslegacyfiles.workers.dev

This is not the Budget S financial application. It contains no customer data, no D1 database and no financial endpoints.

## Deploy staging

```bash
cd workers/api
npm install
npx wrangler login
npx wrangler deploy --env staging
```

No D1, R2, Queue, Workflow, Durable Object or secret is required for this skeleton. Production is deliberately not deployed.

In the audit environment, the local resolver returned a Cloudflare anycast address that was blocked by the network; the Worker was verified through Cloudflare edge IP 104.16.230.132. If a test phone cannot resolve the `workers.dev` host, use a named custom domain/route instead of changing the Worker.

## Safety

- No customer data.
- No financial endpoints.
- No production DNS or routes.
- No secrets in source.
- D1 remains unapproved until `docs/D1_FINANCIAL_INTEGRITY_REPORT.md` exists and passes its gate.

## Next

Phase 2 will create the isolated D1 financial prototype. Do not port lending or ledger modules into this Worker before that gate passes.
