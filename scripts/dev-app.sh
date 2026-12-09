#!/usr/bin/env bash
# Run the Budget S Bank app for local testing: Laravel API + Vite app shell.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ ! -f "$ROOT/backend/.env" ]; then
  echo "Missing backend/.env — copy backend/.env.example and configure SQLite first." >&2
  exit 1
fi

if [ ! -d "$ROOT/frontend/node_modules" ]; then
  echo "Installing frontend dependencies…"
  (cd "$ROOT/frontend" && npm ci)
fi

(cd "$ROOT/backend" && php artisan serve --host=127.0.0.1 --port=8000) &
API_PID=$!
trap 'kill "$API_PID" 2>/dev/null || true' EXIT INT TERM

echo "API  → http://127.0.0.1:8000"
echo "App  → http://localhost:5180  (demo: customer@budgets.ng / BudgetS!Demo2026)"
(cd "$ROOT/frontend" && npm run dev -- --port 5180)
