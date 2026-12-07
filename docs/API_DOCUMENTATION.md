# API Documentation

Base path: `/api`. Authentication is Sanctum SPA session cookies. Fetch `/sanctum/csrf-cookie` first, send `X-XSRF-TOKEN`, and include credentials. Errors return Laravel validation JSON (`message`, `errors`) and appropriate HTTP status.

## Public

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/public/config` | Brand, regulatory position, limits, pricing, AI mode |
| GET | `/public/products` | Active loan products |
| GET | `/public/faqs` | Public FAQ content |
| POST | `/public/quote` | Deterministic quote + schedule (throttled) |
| POST | `/public/contact` | Contact message |
| POST | `/public/complaints` | Public complaint with reference |

## Authentication

`POST /auth/register`, `POST /auth/login`, `POST /auth/staff/login` (staff-only, rejects customer roles), `POST /auth/two-factor/verify`, `POST /auth/forgot-password`, `POST /auth/reset-password`. Authenticated: `GET /auth/me`, `POST /auth/logout`, email/phone code send and verify.

WebAuthn: `GET /auth/webauthn` (credential state), `POST /auth/webauthn/register/options` and `/register` (enrollment), `POST /auth/webauthn/login/options` and `/login` (portal = customer or staff), `DELETE /auth/webauthn/{credential}`. Ceremonies use signed, short-lived, single-use tokens instead of session CSRF.

## Customer (auth + customer middleware)

- Dashboard/profile: `GET /customer/dashboard`, `GET|PUT /customer/profile`
- Addresses/business/guarantors: `POST /customer/addresses`, `PUT /customer/addresses/{id}`, `POST /customer/businesses`, `POST /customer/guarantors`
- KYC: `GET /customer/kyc`, `POST /customer/kyc/submit`, `GET|POST /customer/documents`, `GET /customer/documents/{id}/download`
- Applications: `GET|POST /customer/applications`, `GET /customer/applications/{id}`, `POST .../accept`, `POST .../cancel`
- Loans/payments: `GET /customer/loans`, `GET /customer/loans/{id}`, `GET .../settlement`, `GET /customer/payments`, `GET /customer/payments/{id}/receipt`
- Savings: `GET|POST /customer/savings-goals`, `GET|PUT /customer/savings-goals/{id}`, `POST .../status`, `POST .../contributions`, `GET .../summary`
- Complaints: `GET|POST /customer/complaints`
- Notifications: `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`

## AI

`GET /ai/greeting` (mode, page, returning), `POST /ai/chat` (public/customer/admin mode, page; rate-limited), `GET /ai/history/{token}`, `POST /ai/transcribe` (optional Whisper), `POST /ai/speak` (optional Piper). Admin leads: `GET /admin/leads` and `PUT /admin/leads/{lead}`. The assistant returns `intent`, `message`, `suggestions`, `data`, `disclaimer` and a conversation token.

## Admin (auth + admin + permissions)

Dashboard/search; customers; KYC review/document download; applications/assign/request-info/approve/reject; loans/disburse/payment/reverse/deposit refund/settlement/refresh; payments; collections/overdue/upcoming; deposits; insurance; products; calculator; guarantors; reports and CSV export; communications/templates/broadcast; support; staff/roles/branches; audit logs; settings and regulatory activate/deactivate.

See `backend/routes/api.php` for the authoritative route list and permission middleware. Key responses:

```json
{"data":{"interest_amount":"36000.00","total_repayment":"143500.00","security_deposit_amount":"10000.00","monthly_instalment":"23916.67"}}
```

`POST /admin/loans/{id}/disburse` returns **423** while the regulatory gate is closed. `POST /admin/loans/{id}/payments` accepts an `idempotency_key`; replaying it returns the original payment with `was_existing: true`.
