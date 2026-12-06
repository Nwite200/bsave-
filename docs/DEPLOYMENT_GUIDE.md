# Deployment Guide

Do not deploy to production without explicit approval and completion of the regulatory checklist.

## Topology

- Nginx/TLS termination.
- PHP-FPM 8.3+ serving `backend/public`.
- Built SPA (`frontend/dist`) served by Nginx under the same origin; proxy `/api`, `/sanctum`, `/storage` to Laravel.
- PostgreSQL 16 (private), Redis for cache/queue, object storage for KYC documents.
- Supervisor workers: `php artisan queue:work --sleep=3 --tries=3`.
- Cron: `* * * * * php artisan schedule:run`.

## Build and release

```bash
cd backend
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
php artisan db:seed --class=RolePermissionSeeder
php artisan db:seed --class=SettingsSeeder
php artisan db:seed --class=CatalogSeeder
# Do NOT run DemoDataSeeder in production.

cd ../frontend
npm ci && npm run build
# copy dist/ to the web root or configure Nginx root
```

Environment: see `ENVIRONMENT_SETUP.md`. Set `APP_ENV=production`, `APP_DEBUG=false`, HTTPS cookies, real DB/Redis/mail/storage credentials, and `SANCTUM_STATEFUL_DOMAINS`/`CORS_ALLOWED_ORIGINS` for the production host. Never commit `.env` or the compliance key.

## Operational checks

- `/up` returns healthy; queue and scheduler running.
- Trial balance report shows `balanced: true`.
- Nightly `loans:refresh-statuses` and 08:00 WAT `reminders:dispatch` run.
- Backups restore test completed; audit log export retained.
- Live lending remains disabled until the compliance owner activates it with the out-of-band key.
