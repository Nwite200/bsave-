#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

: "${STAGING_TOKEN:?Set STAGING_TOKEN (staging Worker secret, not committed)}"
: "${ALATPAY_WEBHOOK_SECRET:?Set ALATPAY_WEBHOOK_SECRET (staging Worker secret, not committed)}"
export STAGING_TOKEN ALATPAY_WEBHOOK_SECRET

run_suite() {
  local name="$1"
  local file="$2"
  local attempt
  for attempt in 1 2 3; do
    echo "== ${name} (attempt ${attempt}) =="
    if node "$file"; then
      return 0
    fi
    echo "Retrying ${name} after a transient staging failure..." >&2
    sleep 3
  done
  echo "${name} failed after 3 attempts." >&2
  return 1
}

run_suite "ledger" cloudflare/test/ledger-smoke.mjs
run_suite "phase 3: auth/KYC" cloudflare/test/phase3-smoke.mjs
run_suite "phase 4: banking" cloudflare/test/banking-smoke.mjs
run_suite "phase 5: savings/loans" cloudflare/test/phase5-smoke.mjs
run_suite "phase 6: ALATPay/Wema gating" cloudflare/test/phase6-smoke.mjs
run_suite "phase 7: bills/cards/VIP/Ajo" cloudflare/test/phase7-smoke.mjs
run_suite "phase 8: admin API" cloudflare/test/phase8-smoke.mjs
run_suite "phase 8: finance controls" cloudflare/test/phase8-finance-smoke.mjs
run_suite "phase 8: configuration" cloudflare/test/phase8-config-smoke.mjs
run_suite "phase 8: staff administration" cloudflare/test/phase8-staff-smoke.mjs
run_suite "phase 10: documents/reconciliation/compatibility" cloudflare/test/phase10-smoke.mjs

echo "All staging end-to-end checks passed."
