#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

: "${STAGING_TOKEN:?Set STAGING_TOKEN (staging Worker secret, not committed)}"
: "${ALATPAY_WEBHOOK_SECRET:?Set ALATPAY_WEBHOOK_SECRET (staging Worker secret, not committed)}"
export STAGING_TOKEN ALATPAY_WEBHOOK_SECRET

echo "== ledger =="
node cloudflare/test/ledger-smoke.mjs

echo "== phase 3: auth/KYC =="
node cloudflare/test/phase3-smoke.mjs

echo "== phase 4: banking =="
node cloudflare/test/banking-smoke.mjs

echo "== phase 5: savings/loans =="
node cloudflare/test/phase5-smoke.mjs

echo "== phase 6: ALATPay/Wema gating =="
node cloudflare/test/phase6-smoke.mjs

echo "== phase 7: bills/cards/VIP/Ajo =="
node cloudflare/test/phase7-smoke.mjs

echo "== phase 8: admin API =="
node cloudflare/test/phase8-smoke.mjs

echo "== phase 10: documents/reconciliation/compatibility =="
node cloudflare/test/phase10-smoke.mjs

echo "All staging end-to-end checks passed."
