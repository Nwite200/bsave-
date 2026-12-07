# Budget S — Database Migration Plan (PostgreSQL → D1)

**Version:** 1.0 draft for review
**Status:** Plan only. No production data migration is approved.
**Reference implementation:** Laravel + PostgreSQL at milestone `d61d0a9`.

---

## 1. Objectives

1. Preserve all existing data and behaviour while adding banking tables.
2. Move Cloudflare-hosted modules from PostgreSQL decimals to D1 integer kobo without losing value.
3. Keep the partner ledger authoritative for funds.
4. Allow per-module cutover and rollback.
5. Never perform uncontrolled dual writes of financial transactions.

## 2. Current PostgreSQL inventory (51 tables)

| Group | Tables | Migration treatment |
| --- | --- | --- |
| Framework | users, password_reset_tokens, sessions, personal_access_tokens, cache, cache_locks, jobs, job_batches, failed_jobs | Reimplement in Workers/D1; do not copy framework internals verbatim |
| Identity | roles, permissions, permission_role, phone_verification_codes, two_factor_challenges, webauthn_credentials, audit_logs | Port with schema review |
| Customers | customers, customer_addresses, customer_consents, customer_documents, customer_kyc_records, businesses, guarantors, verification_requests, leads, contact_messages, complaints | Port; documents move to R2 |
| Lending | loan_products, loan_applications, loan_approvals, loans, loan_schedules, loan_transactions, payment_records, repayment_allocations, security_deposits, insurance_records | Port after parity tests |
| Ledger | ledger_accounts, ledger_transactions, ledger_entries | Port; widen chart of accounts for banking |
| Savings | savings_goals, savings_contributions | Port as planning goals; add partner savings separately |
| Operations | communication_logs, message_templates, notifications, provider_integrations, system_settings | Port with secrets moved to Workers secrets |
| AI | ai_conversations, ai_messages, ai_action_logs | Port; redact sensitive fields |
| Branches | branches | Port |

## 3. New banking tables (proposed)

Names are provisional; final schema follows partner discovery.

### 3.1 Partner integration

```
partner_connections        partner, environment, status, credentials_ref, capabilities
partner_requests           idempotency_key, operation, request_hash, partner_reference, status, attempts
partner_events             event_id UNIQUE, type, signature_ok, received_at, processed_at, payload_r2_key
partner_event_attempts     event_id, attempt, error, next_retry_at
partner_health             partner, checked_at, latency_ms, status
```

### 3.2 Accounts

```
bank_accounts              customer_id, partner, partner_account_ref, account_number,
                           bank_code, currency, status, opened_at, closed_at
account_balances           account_id, ledger_kobo, available_kobo, partner_sequence,
                           source, observed_at
account_limits             account_id, tier, daily_out_kobo, per_txn_kobo, monthly_out_kobo
account_status_history     account_id, from_status, to_status, reason, actor_id, at
```

### 3.3 Money movement

```
beneficiaries              customer_id, bank_code, account_number, name, status, verified_at
deposit_intents            account_id, reference, expected_kobo, status, expires_at
bank_transactions          account_id, partner_txn_id UNIQUE, direction, amount_kobo,
                           fee_kobo, status, value_date, narration, partner_payload_r2_key
transaction_status_history transaction_id, from_status, to_status, source, at
transfer_instructions      customer_id, from_account_id, beneficiary_id, amount_kobo,
                           fee_kobo, idempotency_key UNIQUE, status, partner_reference,
                           step_up_token_id, created_by, approved_by
withdrawal_instructions    account_id, amount_kobo, fee_kobo, idempotency_key UNIQUE,
                           status, partner_reference, step_up_token_id
step_up_tokens             user_id, purpose, channel, expires_at, consumed_at, hash
```

### 3.4 Savings (partner-held)

```
savings_products           partner_product_ref, name, type, rate_bps, terms_version
savings_accounts           customer_id, partner_account_ref, product_id, status, opened_at
savings_transactions       savings_account_id, partner_txn_id, direction, amount_kobo, posted_at
```

Existing `savings_goals` and `savings_contributions` remain planning records. Add a nullable link to a real savings account only where a confirmed contribution exists.

### 3.5 Personal finance

```
pf_categories              customer_id NULL (system) or owner, name, kind
pf_entries                 customer_id, kind, amount_kobo, category_id, occurred_on, source, external_ref
pf_budgets                 customer_id, month, category_id, limit_kobo
pf_import_batches          customer_id, source, imported_at, row_count, status
```

### 3.6 Reconciliation, disputes, statements

```
reconciliation_runs        date, partner, status, opened_at, closed_at, difference_kobo
reconciliation_items       run_id, partner_txn_id, internal_txn_id, classification, difference_kobo
disputes                   customer_id, transaction_id, reason, status, partner_case_ref, sla_due_at
dispute_events             dispute_id, actor, note, evidence_r2_key, at
statements                 account_id, period_start, period_end, r2_key, generated_at, hash
```

### 3.7 Ledger extensions

Add accounts for:

- customer deposit liability,
- partner settlement / due-from-partner,
- due-to-partner,
- suspense / unallocated deposits,
- transfer fees income,
- chargebacks and reversals,
- card clearing (future).

Every new account needs a documented normal balance and posting rule.

## 4. Money conversion: decimals → integer kobo

Rules:

1. Source columns are PostgreSQL decimals. Treat them as strings, never floats.
2. Convert with decimal string parsing: `kobo = whole * 100 + fraction`.
3. Reject values with more than two decimal places unless a documented rounding policy applies.
4. Round half-up only at explicitly defined business boundaries; never per intermediate step.
5. Store `INTEGER` kobo in D1 with CHECK `>= 0` where appropriate.
6. JSON APIs accept and return integer kobo only.
7. Display formatting happens in the frontend; no money formatting in SQL.
8. Add property tests over boundaries: 0, 1 kobo, 99 kobo, 100 kobo, large values, negative adjustments.
9. Compare Laravel and D1 totals after conversion for every migrated module.

Known issue to fix during migration: `SavingsGoal::plannedTotal()` uses PHP `float`. Replace with integer arithmetic before parity claims.

## 5. Identifier strategy

- Preserve existing numeric ids where safe for continuity.
- New banking tables use stable opaque ids or ULIDs/UUIDs for external references.
- Never reuse partner references.
- Unique constraints on every partner transaction id and idempotency key.
- Do not expose sequential ids where enumeration creates risk.

## 6. Migration phases

| Phase | Scope | Data | Gate |
| --- | --- | --- | --- |
| M0 | Schema design, conversion spec, test harness | None | Reviewed |
| M1 | Identity, roles, sessions, audit | Users, roles, permissions | Auth parity tests |
| M2 | Customers, KYC, documents (R2) | Synthetic first, then approved copy | KYC parity and access tests |
| M3 | Accounts and balances | Synthetic | Partner sandbox E2E |
| M4 | Deposits and webhooks | Synthetic | D1 deposit tests |
| M5 | Withdrawals, transfers, beneficiaries | Synthetic | D1 money-out tests |
| M6 | Savings accounts and goals | Synthetic | Partner savings sandbox |
| M7 | PFM | Synthetic | Report reconciliation |
| M8 | Loans | Full lending fixtures | Laravel parity |
| M9 | Reconciliation and disputes | Synthetic | Daily close rehearsal |
| M10 | AI and notifications | Synthetic | Redaction and permission tests |
| M11 | Cutover | Approved production data only | Written approval |

## 7. Dual-run and cutover rules

Allowed:

- Read-only shadow reads comparing Laravel and Workers responses.
- Replaying synthetic fixtures against both.
- Daily total comparison without writing to the partner.

Not allowed without explicit approval and a reconciliation design:

- Writing the same financial instruction to both systems.
- Both systems calling the partner.
- Copying production data into staging.
- Switching customer traffic mid-reconciliation.

Cutover per module:

1. Announce window and owner.
2. Freeze writes for the module if required.
3. Reconcile final balances.
4. Switch feature flag.
5. Verify with smoke tests.
6. Keep Laravel read-only for rollback.
7. Record sign-off.

Rollback:

- Feature flag back to Laravel for reads.
- Stop partner calls from Workers.
- Reconcile any in-flight `unknown` instructions.
- Restore D1 only from an approved bookmark, then reconcile the gap.

## 8. Data quality and PII

- Profile source data before migration: nulls, duplicates, orphan FKs, invalid statuses, negative amounts.
- Normalise phone numbers and emails.
- Verify every customer has a unique identity.
- Move documents to private R2 with signed access; never public.
- Encrypt or tokenise sensitive identifiers where required.
- Define retention and deletion for KYC, statements and logs.
- Keep migration audit records.

## 9. Constraints and D1 limitations

- D1 rejects `RAISE()` in triggers; use guard tables.
- Zero-row updates do not abort a batch; use operation tokens.
- No interactive transactions or row locks.
- Batch size and statement limits must be measured.
- Foreign keys must be enabled and tested.
- Long-running imports may need chunking.
- Time Travel retention must meet policy.

## 10. Testing

- Schema migration from empty and from each prior version.
- Manual rollback and re-apply.
- Conversion property tests.
- Row-count and total reconciliation per table.
- FK/orphan checks.
- Ledger trial balance after migration.
- Laravel vs D1 fixture comparison per module.
- Backup, restore and Time Travel rehearsal.

## 11. Effort and sequencing (relative)

| Workstream | Size | Dependency |
| --- | --- | --- |
| Conversion spec and harness | M | None |
| Identity/auth parity | M | D1 auth slice |
| KYC + documents to R2 | L | Partner KYC requirements |
| Accounts + balances | L | Partner sandbox |
| Deposits + webhooks | L | Partner webhook spec |
| Withdrawals + transfers | XL | Partner money-out API and step-up |
| Savings | L | Partner savings products |
| PFM | M | None |
| Loans parity | XL | D1 lending gate |
| Reconciliation + disputes | L | Partner files/API |
| Cutover | L | All gates and approvals |

Do not compress money-movement work to meet a date.

## 12. Approval gates

Migration may begin only when:

1. Partner model is agreed.
2. Conversion specification is reviewed.
3. D1 banking test plan passes for the module.
4. Reconciliation design is approved.
5. Rollback is rehearsed.
6. Data-protection review is complete.
7. Written production approval exists.

Until then, only synthetic staging data may be used.
