#!/bin/sh
set -e

cd /var/www/html

: "${PORT:=8080}"

php artisan package:discover --ansi || true
php artisan config:clear
php artisan config:cache
php artisan view:cache || true

# Safe to run on every boot; Laravel migrations are idempotent.
php artisan migrate --force

# First deployment only. Set SEED_DATABASE=false after the initial seed.
if [ "${SEED_DATABASE:-false}" = "true" ]; then
  php artisan db:seed --force || true
fi

# Run the scheduler inside the same container for the demo deployment.
php artisan schedule:work >/tmp/schedule.log 2>&1 &

exec php artisan serve --host=0.0.0.0 --port="$PORT"
