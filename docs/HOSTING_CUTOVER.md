# Moving Budget Save off the Mac

## Why this is required

Cloudflare currently does three jobs:

```text
budgetsavebank.com / www       → static website Worker
portal.budgetsavebank.com      → static staff portal Worker
api.budgetsavebank.com/api     → Worker proxy to Laravel
```

The first two are fully Cloudflare-hosted. The third is **not**. The API Worker
proxies to `origin.budgetsavebank.com`, which is a Cloudflare Tunnel to Laravel
running on the Mac.

Cloudflare Workers cannot run Laravel/PHP. Cloudflare Containers require the
Workers Paid plan and still need a persistent database; they are not a drop-in
replacement for this Laravel + PostgreSQL application.

So when the Mac is off:

- the public website still loads
- the staff portal still loads
- **login, banking, ALATPay funding, payouts, VIP Investment and the APK API fail**

## Target architecture

```text
Users
  → Cloudflare (website + portal + api proxy)
      → Laravel on a server/Render
          → PostgreSQL
```

The public hostnames stay the same. The APK stays the same. The web and portal
frontends do not need rebuilding. Only the API Worker origin changes.

## What stays the same

- `https://budgetsavebank.com`
- `https://www.budgetsavebank.com`
- `https://portal.budgetsavebank.com`
- `https://api.budgetsavebank.com/api`
- Android package `ng.budgets.app`
- ALATPay static-wallet funding
- Wema payout simulator / live gate
- VIP Investment
- transaction history
- Cloudflare DNS, TLS and custom domains

## Option A — Render (recommended for speed)

A `render.yaml` and `backend/Dockerfile` are included.

1. Create/sign in to a Render account with GitHub.
2. Push this repository to GitHub (already at `Nwite200/bsave-`).
3. Render Dashboard → **New → Blueprint** → select the repository.
4. Render reads `render.yaml` and creates:
   - `bsave-api` web service
   - `bsave-postgres` database
5. Fill the `sync: false` environment variables from `backend/.env`:
   - `APP_KEY`
   - `STAGING_ACCESS_USER`
   - `STAGING_ACCESS_PASSWORD`
   - `ALATPAY_BUSINESS_ID`
   - `ALATPAY_SECRET_KEY`
   - `ALATPAY_PUBLIC_KEY`
   - `ALATPAY_WEBHOOK_SECRET`
   - `WEMA_PAYOUT_*` (only if live payout credentials exist)
6. First deploy runs migrations and seeds the demo data.
7. After the first successful deploy, set `SEED_DATABASE=false` in Render.
8. Open the Render URL and confirm:

```bash
curl https://<render-service>.onrender.com/up
curl https://<render-service>.onrender.com/api/public/config
```

9. Point both Workers at the Render origin:

```bash
printf 'https://<render-service>.onrender.com' | npx wrangler secret put LARAVEL_STAGING_ORIGIN
printf 'https://<render-service>.onrender.com' | npx wrangler secret put LARAVEL_STAGING_ORIGIN --config wrangler.portal.jsonc
```

10. Test:

```bash
curl https://api.budgetsavebank.com/api/public/config
```

Then log in to the portal and the customer app.

### Render notes

- `plan: free` sleeps after inactivity. The first request takes ~30 seconds.
  Use `starter` for an always-on service.
- The free PostgreSQL plan is for testing; use a paid database for real use.
- The Docker entrypoint uses `php artisan serve` for a simple demo deployment.
  For higher traffic, move to nginx + PHP-FPM, Laravel Octane, or a VPS.
- KYC uploads use local storage. On Render this is ephemeral unless a disk or
  S3-compatible storage is added. Move uploads to Cloudflare R2 or a Render disk
  before real customer onboarding.
- `SEED_DATABASE=true` creates demo data. It does not copy the current SQLite
  file. The current data can be migrated separately if needed.

## Option B — VPS (full control)

Use any Ubuntu VPS with Docker and a domain.

```bash
# on the VPS
git clone https://github.com/Nwite200/bsave-.git
cd bsave-/backend
cp .env.example .env
# fill APP_KEY, DB_*, ALATPAY_*, WEMA_*, STAGING_ACCESS_*
docker build -t bsave-api .
docker run -d --restart unless-stopped \
  -p 8080:8080 \
  --env-file .env \
  -v bsave-storage:/var/www/html/storage \
  --name bsave-api \
  bsave-api
```

Put Caddy or nginx in front with HTTPS, or run `cloudflared` on the VPS and
point `origin.budgetsavebank.com` at it. Then update the Worker secret to the
VPS HTTPS origin.

For PostgreSQL:

```bash
docker run -d --restart unless-stopped \
  --name bsave-db \
  -e POSTGRES_DB=budget_s \
  -e POSTGRES_USER=budget_s \
  -e POSTGRES_PASSWORD='<strong-password>' \
  -v bsave-pg:/var/lib/postgresql/data \
  postgres:16
```

Set `DB_CONNECTION=pgsql`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`,
`DB_PASSWORD` in the backend environment.

## Option C — Keep the Mac

Only for testing. The Mac must remain on, online, and logged in. The launchd
service `ng.budgetsave.tunnel` restarts the named tunnel after crashes, but it
cannot survive a powered-off Mac.

## Cutover checklist

- [ ] Laravel deployed and healthy
- [ ] Database migrated/seeded
- [ ] `/api/public/config` returns 200
- [ ] Staff login works
- [ ] Customer login works
- [ ] ALATPay funding endpoint works
- [ ] Payout config and simulator work
- [ ] VIP Investment endpoint works
- [ ] `api.budgetsavebank.com` points at the new origin
- [ ] `portal.budgetsavebank.com` login works
- [ ] APK login works
- [ ] Cloudflare Access is configured on the portal (recommended)
- [ ] Mac tunnel/launchd disabled
- [ ] Backups and monitoring enabled

## Rollback

Keep the Mac tunnel and launchd service until the new host has passed the
checklist. To roll back, point `LARAVEL_STAGING_ORIGIN` back to
`https://origin.budgetsavebank.com` on both Workers and restart the Mac tunnel.

## Current state

- Website/portal/API/APK: live
- ALATPay deposits: live
- Wema payouts: simulator live; real transfers gated pending official schema
- Tests: 79 passed, 480 assertions
- Backend host: Mac + named Cloudflare Tunnel
- Backend database: local SQLite (`backend/database/database.sqlite`)
- Single point of failure: the Mac
