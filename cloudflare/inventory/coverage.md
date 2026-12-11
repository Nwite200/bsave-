# Cloudflare API coverage

This is a route-group coverage report against `cloudflare/inventory/routes.json`
and the Laravel reference. It is not a claim that every Laravel route is ported.

## Implemented and tested on staging

| Area | Routes |
|---|---|
| Public | config, products, loan quote (GET/POST), contact, complaints, FAQs |
| Auth | CSRF cookie, customer login, staff login, registration, me/user, logout |
| KYC | status, identity submit, `kyc/submit` alias, selfie capture, document upload/list/download, admin review |
| Profile | customer profile read/update, addresses, businesses, guarantors |
| Banking | dashboard, transactions, statement, CSV download, PIN, deposit, withdraw, transfer, beneficiaries |
| Savings | goals list/create/show/status, fund, withdraw, contributions alias |
| Loans | applications list/create/show/accept/cancel, loans list/show/settlement, repayments, payments, receipt |
| ALATPay | overview, wallet create/verify, sync, collections, signed webhook, staging simulator |
| Payouts | config, banks, name enquiry, list/create/show/refresh (disabled unless verified/mock) |
| Bills | catalog, validate, pay, history, receipt |
| Cards | list, create, PIN-protected details, update, terminate |
| VIP | list/create/show, admin list, monthly advance and principal return |
| Ajo | customer list/create, admin list/approve/reject |
| Daily savings | customer summary, admin list and idempotent credit |
| Admin | dashboard, customers list/show/update/message, KYC queue/show/verify/reject, applications/loans, payments/reversal, collections, deposits, insurance, payouts, ALATPay, VIP, settings, products, staff/roles/branches, support, leads, communications, portfolio, audit logs |
| Reconciliation | D1 read models vs Durable Object ledger, savings and loan schedules |

## Compatibility aliases added for existing clients

- `GET /api/user`
- `POST /api/customer/kyc/submit`
- `POST /api/customer/savings-goals/:id/contributions`
- `POST /api/customer/applications/:id/cancel`
- `GET /api/customer/payments/:id/receipt`

## Not implemented in Workers

These remain on Laravel or are blocked:

- Password reset, email verification, 2FA challenges, WebAuthn.
- Leads, complaints, support messages, communications templates/broadcast.
- Staff/roles/branch management, role permission editing, settings.
- Product admin writes, guarantors, insurance, security-deposit admin, payment reversal.
- Collections overdue/upcoming/summary and report exports.
- Admin KYC document queue beyond download/review.
- Live ALATPay calls (mock is verified; live credentials and payload validation still required).
- Live Wema payouts, name enquiry and status checks (schema/credentials unavailable).
- Dividends: no source table or route exists in the Laravel reference.
- Existing KYC files still need a full R2 migration; new uploads already use R2.
- Full Laravel bank-ledger reconciliation for real records.
- Website, staff portal and Android traffic cutover (blocked on sign-off).

## Production status

- `api.budgetsavebank.com`, `portal.budgetsavebank.com`, the public website and
  Android app still use the existing Laravel API.
- The Cloudflare stack remains staging-only.
- Live payouts remain disabled.
