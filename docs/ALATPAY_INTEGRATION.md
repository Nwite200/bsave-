# ALATPay (Wema Bank) collections

## What ALATPay provides

ALATPay is the **collection partner**, not a full bank or wallet API.

| Capability | Used here |
|---|---|
| Dedicated static Wema account per customer | **Yes** |
| Incoming bank-transfer collection history | **Yes** |
| Webhook notifications | **Yes** (optional; polling works without it) |
| Card / USSD / payment links | Not enabled in this phase |
| Outbound transfers / payouts | **Pending separate ALATPay payout documentation** |
| Internal wallet, loans, savings, VIP Investment | **No — stays in Budget Save's ledger** |

The internal ledger remains the source of truth. ALATPay confirms money received; Budget Save credits the customer's wallet.

## Customer flow

1. Customer completes KYC with a BVN.
2. **Add money → Get your dedicated Wema account.**
3. Customer re-enters their BVN and consents. The BVN is checked against the KYC fingerprint, sent to ALATPay, and **not stored**.
4. ALATPay sends an OTP to the phone linked to the BVN.
5. Customer enters the OTP. ALATPay returns the dedicated account number and account name.
6. Customer transfers from any Nigerian bank app to that account.
7. ALATPay confirms the collection. Budget Save credits the wallet, posts the ledger entry and creates a wallet transaction.
8. The customer can tap **Check for payment**; a five-minute background job also reconciles all active wallets.

Only one individual static wallet is created per customer. A customer with an existing wallet at ALATPay must be reconciled by support before another is created.

## API endpoints

Customer:

```text
GET  /api/customer/alatpay
POST /api/customer/alatpay/wallet
POST /api/customer/alatpay/wallet/verify
POST /api/customer/alatpay/sync
GET  /api/customer/alatpay/collections
```

Staff (`reports.view`):

```text
GET  /api/admin/alatpay
POST /api/admin/alatpay/sync
POST /api/admin/alatpay/wallets/{wallet}/sync
```

Public webhook:

```text
POST /api/webhooks/alatpay
```

## Webhook

- Header: `x-signature`
- Signature: `base64(HMAC-SHA256(raw body, ALATPAY_WEBHOOK_SECRET))`
- ALATPay source IP documented as `74.178.162.156` (signature is the primary control; IP is not enforced because the request passes through Cloudflare).
- The webhook **does not credit from the payload**. It identifies the wallet and re-queries ALATPay's collection history, then credits idempotently.
- Set the ALATPay dashboard webhook URL to:

```text
https://api.budgetsavebank.com/api/webhooks/alatpay
```

If the dashboard still points to another system (for example a Supabase function), collections are still reconciled by the five-minute `alatpay:sync` job and the customer's **Check for payment** button.

## Reconciliation

```bash
php artisan alatpay:sync
php artisan alatpay:sync --wallet=123
```

Scheduled every five minutes, without overlapping.

Crediting is idempotent:

- `alatpay_collections.provider_transaction_id` is unique.
- The wallet transaction and journal entry use the same provider transaction key.
- Re-running the job or receiving repeated webhooks cannot double-credit.

Ledger entry:

```text
Dr 1000 Cash and Sandbox Settlement
Cr 2000 Customer Wallet Liability
```

## Configuration

Server-only `.env` values (never commit real values):

```dotenv
ALATPAY_ENABLED=true
ALATPAY_BASE_URL=https://apibox.alatpay.ng
ALATPAY_BUSINESS_ID=
ALATPAY_SECRET_KEY=
ALATPAY_PUBLIC_KEY=
ALATPAY_WEBHOOK_SECRET=
ALATPAY_WEBHOOK_URL=https://api.budgetsavebank.com/api/webhooks/alatpay
ALATPAY_STATIC_WALLET_TYPE=1
ALATPAY_BANK_NAME="Wema Bank"
ALATPAY_BANK_CODE=035
ALATPAY_SYNC_MINUTES=5
ALATPAY_MOCK=false
```

`ALATPAY_MOCK=true` is a local simulator only and is refused in production.

## Security notes

- The secret key and webhook key are server-side only. They are never sent to the browser or APK.
- The BVN is sent to ALATPay over HTTPS, checked against the KYC HMAC fingerprint, and not persisted in plaintext.
- The public key is not used by the current server-side integration.
- Rotate the live keys after configuring them if they were shared in chat or another insecure channel, then update `.env`.
- Webhook events are stored in `alatpay_webhook_events` for audit; headers are filtered to avoid storing cookies or authorization data.

## Current verification

- Live ALATPay credentials authenticated successfully.
- Static-wallet list and collection-history endpoints returned live data.
- Live collection history shape matches the reconciler.
- Live webhook endpoint verified: invalid signatures return 401; valid signatures are accepted and logged.
- Customer and staff UI verified with provider-shaped fixtures.
- **Live wallet creation still needs a real customer BVN + OTP test.** Do not use a random BVN against live keys.

## Pending: payouts

The public ALATPay documentation covers collections, settlements and transaction monitoring, but **not an outbound transfer/payout endpoint**. Withdrawals and outgoing transfers therefore remain sandbox/manual.

To finish the payout integration, provide the ALATPay payout documentation:

- endpoint and HTTP method
- authentication/headers
- request and response payloads
- status/confirmation flow
- webhook events for payouts
- limits, fees and settlement timing

## Fee reconciliation

Collections are credited at the amount ALATPay reports as collected. ALATPay fees are deducted at settlement and are not yet posted per collection. A settlement reconciliation step should post provider fees to ledger account `5100 Provider and Collection Fees` once the settlement feed is mapped.
