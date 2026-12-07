# Database Schema

PostgreSQL 16. Migrations live in `backend/database/migrations`.

## Identity and KYC

- `branches` — multi-branch extension point.
- `roles`, `permissions`, `permission_role` — RBAC.
- `users` — staff and customers, role, branch, status, MFA flag, last login.
- `customers` — unique user, reference, personal/employment/business profile, KYC state, credit score, next of kin, soft delete.
- `customer_addresses`, `customer_consents`, `customer_documents` (private path, review state).
- `customer_kyc_records` — only last-4 identifiers plus hashed metadata; never raw BVN/NIN.
- `verification_requests` — provider type, status, reference, request/response metadata, timestamps.
- `provider_integrations` — disabled by default; encrypted credentials cast.
- `businesses`, `guarantors` — context and consent, with verification state.

## Lending

- `loan_products` — category, limits, rates, active flag, review metadata.
- `loan_applications` — status, immutable `pricing_snapshot`, computed amounts, agreement fields, test flag.
- `loan_approvals` — level, approver, decision, notes, time.
- `loans` — application, product, pricing snapshot, totals, outstanding, status, environment/test flag, approval and disbursement actors.
- `loan_schedules` — per-instalment principal/interest/insurance/annual charge, paid amount, status, unique `(loan_id, installment_no)`.
- `payment_records` — unique reference, unique idempotency key, receipt, status, provider metadata.
- `repayment_allocations` — payment to schedule/component breakdown.
- `loan_transactions` — immutable operational transaction trail, reversal links.
- `security_deposits` — required/collected, held/refunded state, ledger link. Excluded from revenue.
- `insurance_records` — premium, cover, policy and provider state.

## Accounting and operations

- `ledger_accounts` — seeded chart of accounts.
- `ledger_transactions` — unique reference/idempotency, source morph, status, test flag.
- `ledger_entries` — debit/credit lines constrained by service to balance exactly.
- `notifications` — in-app inbox (UUID).
- `message_templates`, `communication_logs` — template keys, dedupe, delivery state, masked recipient.
- `system_settings` — typed key/value configuration, public flag.
- `audit_logs` — actor, action, auditable morph, before/after, request metadata.
- `contact_messages`, `complaints` — support and the complaints procedure.
- `savings_goals`, `savings_contributions` — planning data only.
- `ai_conversations`, `ai_messages`, `ai_action_logs` — scoped history, role-aware context and proposed/refused actions.
- `leads` — consented AI-collected enquiries, source page, conversation, assignment and follow-up status.
- `phone_verification_codes`, `two_factor_challenges` — hashed, expiring, attempt-limited codes.
- `webauthn_credentials` — user, credential id (base64url), public key PEM, signature counter, AAGUID, transports, last used. Private biometric data never leaves the device.

## Relationships and safeguards

Foreign keys, unique constraints, and indexes cover customer/reference lookups, status queues and due-date queries. Financial updates run inside database transactions with `lockForUpdate`. Currency fields are `numeric(15,2)`; rates are `numeric(6,4)`.

## Extension points

Memberships, savings products, dividend declarations and multi-currency can be added as separate modules without altering historical lending rows. All money-bearing records already carry currency context at the service/ledger layer.
