# Cloudflare production cutover runbook

**Status:** preparation only. Production traffic, DNS, the Laravel host and the
Android app are unchanged. Do not execute this runbook without written sign-off.

## 1. Go/no-go gates

Cutover is blocked until every item is true:

- `cloudflare/scripts/run-staging-e2e.sh` passes against the staging Worker.
- `/api/admin/reconciliation` returns `balanced: true` and `mismatches: []`.
- The Laravel bank ledger has been reconciled against the Durable Object ledger
  for real (non-demo) data.
- Production D1, R2, Queue and DLQ resources exist and migrations are applied.
- Cloudflare Access protects staff/admin routes.
- Wema payout specification and credentials are officially confirmed, or
  payouts remain disabled at launch.
- ALATPay live credentials and webhook secret are installed and a live
  collection has been validated in a non-production business account.
- Website, staff portal and Android app builds point to the new API in a
  staging build and pass their own end-to-end tests.
- Legal, compliance and operations sign-off is recorded.

## 2. Production resources

Use `cloudflare/wrangler.production.example.jsonc` as the template.

1. Create the production D1 database, R2 bucket, queue and DLQ.
2. Replace every `REPLACE_WITH_*` placeholder.
3. Set secrets with `wrangler secret put`:
   - `STAGING_TOKEN` is **not** used in production. Do not create it.
   - `KYC_FINGERPRINT_KEY`
   - `ALATPAY_SECRET_KEY`, `ALATPAY_BUSINESS_ID`, `ALATPAY_WEBHOOK_SECRET`
   - Wema credentials only after verification.
4. Keep `ALATPAY_MODE=live` and `WEMA_PAYOUT_MODE=live` until the partner
   validation is complete. Start with `disabled`.
5. Apply migrations with `wrangler d1 migrations apply ... --remote`.
6. Deploy the Durable Object class and Worker.

## 3. Data migration

1. Take a fresh SQLite/PostgreSQL backup with checksums.
2. Export the production schema and data with `cloudflare/scripts/export-sqlite.py`.
3. Import real records with `is_demo = 0`; never reuse demo opening balances.
4. Exclude or rotate sessions, personal access tokens, password resets, webhook
   payloads and unredacted audit logs.
5. Copy existing KYC documents to the production R2 bucket and update
   `customer_documents.path`; verify downloads through the Worker.
6. Build real opening balances from the Laravel `bank_journal_entries` /
   `bank_journal_lines` ledger. Do **not** run `/api/staging/bootstrap-ledger`
   in production; it creates demo openings.
7. Run `ledger-openings` checks only as a staging utility.

## 4. Verification before DNS

- Run the full smoke suite against a production-named preview Worker with a
  disposable data copy.
- Verify login, CSRF, PIN, registration, KYC, statements, transfers, savings,
  loans, repayments, bills, cards, VIP, Ajo and admin permissions.
- Verify trial balance and reconciliation are balanced after each operation.
- Verify R2 uploads/downloads and that document paths are never returned.
- Verify rate limits, security headers, CORS and error responses.
- Confirm live payouts are still disabled unless formally approved.

## 5. DNS and traffic switch

1. Lower DNS TTL at least 24 hours before cutover.
2. Route `api.budgetsavebank.com` to the production Worker.
3. Keep the Laravel host running read-only as a fallback.
4. Canary a small percentage of traffic, then increase.
5. Update website/portal environment API base URLs and release the Android app.
6. Watch 4xx/5xx rates, auth failures, ledger latency and queue depth.

## 6. Rollback

1. Repoint DNS to the existing Laravel tunnel/host.
2. Stop writes to the Worker or leave it read-only.
3. Preserve D1, R2 and Durable Object state for investigation.
4. Reconcile any writes accepted by the Worker before rollback.
5. Do not delete production data during rollback.

## 7. Post-cutover

- Daily reconciliation: D1 read models vs Durable Object ledger.
- Daily ALATPay settlement and webhook review.
- Weekly payout reconciliation once Wema is enabled.
- Rotate secrets and review Access/WAF rules monthly.
- Keep the staging Worker isolated and its staging-token endpoints unreachable
  from production.

## 8. Explicit non-actions

- No production DNS change has been made.
- No production Worker has been deployed.
- No production secrets are stored in Git.
- Live Wema payouts remain disabled.
