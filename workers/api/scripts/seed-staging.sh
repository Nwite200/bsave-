#!/usr/bin/env bash
# Seed synthetic staging users into the auth-slice D1 database.
# No real customer data is inserted. Passwords are read from the environment
# and hashed with PBKDF2-SHA256 before they reach SQL.
set -euo pipefail

DB_NAME="${DB_NAME:-budget-s-auth-staging}"
TARGET="${TARGET:---remote}"
CUSTOMER_EMAIL="${CUSTOMER_EMAIL:-customer@budgets.ng}"
STAFF_EMAIL="${STAFF_EMAIL:-staff@budgets.ng}"

: "${SEED_CUSTOMER_PASSWORD:?Set SEED_CUSTOMER_PASSWORD}"
: "${SEED_STAFF_PASSWORD:?Set SEED_STAFF_PASSWORD}"

hash_password() {
  python3 - "$1" <<'PY'
import base64, hashlib, os, sys
password = sys.argv[1].encode()
salt = os.urandom(16)
iterations = 100_000
derived = hashlib.pbkdf2_hmac('sha256', password, salt, iterations, dklen=32)
b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip('=')
print(f"pbkdf2$sha256${iterations}${b64(salt)}${b64(derived)}")
PY
}

CUSTOMER_HASH="$(hash_password "$SEED_CUSTOMER_PASSWORD")"
STAFF_HASH="$(hash_password "$SEED_STAFF_PASSWORD")"
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

SQL="$(mktemp)"
trap 'rm -f "$SQL"' EXIT
cat > "$SQL" <<SQL
PRAGMA foreign_keys = ON;
DELETE FROM users WHERE lower(email) IN (lower('$CUSTOMER_EMAIL'), lower('$STAFF_EMAIL'));
INSERT INTO users (id, name, email, phone, password, role_id, branch_id, status, email_verified_at, two_factor_enabled, created_at)
VALUES (1, 'Adaeze Okafor', lower('$CUSTOMER_EMAIL'), '+2348040000001', '$CUSTOMER_HASH', 1, 1, 'active', '$NOW', 0, '$NOW');
INSERT INTO customers (id, user_id, reference, first_name, last_name, phone, email, kyc_status, onboarding_step, created_at)
VALUES (1, 1, 'BSC-000001', 'Adaeze', 'Okafor', '+2348040000001', lower('$CUSTOMER_EMAIL'), 'unverified', 'profile', '$NOW');
INSERT INTO users (id, name, email, phone, password, role_id, branch_id, staff_code, status, email_verified_at, two_factor_enabled, created_at)
VALUES (2, 'Chinedu Eze', lower('$STAFF_EMAIL'), '+2348040000002', '$STAFF_HASH', 2, 1, 'STF-001', 'active', '$NOW', 0, '$NOW');
SQL

npx wrangler d1 execute "$DB_NAME" "$TARGET" --file="$SQL"
