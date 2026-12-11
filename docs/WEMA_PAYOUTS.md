# Wema Merchant Payout API integration

## Status

**Live payouts are disabled.** The secure payout core, ledger reservation, state machine, reconciliation, admin visibility and customer flow are implemented and tested with a mocked provider. The real Wema adapter is present but gated behind `WEMA_PAYOUT_VERIFIED=false` because the official request/response schema and encryption-field mapping could not be confirmed from the public developer portal.

Do not set `WEMA_PAYOUT_VERIFIED=true` until the official specification has been checked and a sandbox transfer has been completed.

## Documentation gap

The URL supplied for the payout API, `https://developer.alatpay.ng/`, currently serves an **empty Azure API Management developer portal**:

- The page only contains an Overview and a link back to `https://docs.alatpay.ng/`.
- No API catalog, operation list, request schema, response schema or encryption examples are exposed.
- The portal's TLS certificate has expired.
- `docs.alatpay.ng` documents collections, static wallets, settlements and transaction monitoring, but **not** the Merchant Payout endpoints.
- The APIM management endpoint in `config.json` uses placeholder subscription/resource-group IDs and is not public.

Because of that, the following are **unverified** and isolated in `app/Services/Payout/WemaPayoutClient.php`:

- exact authentication payload
- whether the password, the whole body, or specific fields are AES-encrypted
- exact NIP bank-list payload
- exact name-enquiry payload and response field names
- exact fund-transfer payload and response field names
- exact status-query method, query parameter names and response fields
- balance endpoint (not documented)

The adapter uses the endpoint paths supplied in the brief and conservative field names. It must be corrected against the official schema before live use.

## Architecture

```text
Customer app
  → POST /api/customer/payouts
  → PayoutService
      → reserve wallet funds in the internal ledger
      → PayoutProvider (Wema adapter)
      → state machine + audit events
      → settle, release or hold the reservation
```

The internal ledger remains the source of truth. Wema confirms the bank transfer; it does not hold customer wallets.

## Customer flow

1. Enter amount, bank and 10-digit account number.
2. Name enquiry resolves the beneficiary name.
3. Customer confirms the beneficiary and enters the transaction PIN.
4. Funds are reserved atomically:

```text
Dr 2000 Customer Wallet Liability
Cr 2050 Payout Clearing
```

5. The transfer is submitted with a unique reference.
6. The bank response moves the payout to `successful`, `failed` or `unknown`.
7. On success:

```text
Dr 2050 Payout Clearing
Cr 1000 Cash and Sandbox Settlement
```

8. On confirmed failure:

```text
Dr 2050 Payout Clearing
Cr 2000 Customer Wallet Liability
```

A refund wallet transaction is created and the original withdrawal is marked reversed.
9. On a bank reversal after success:

```text
Dr 1000 Cash and Sandbox Settlement
Cr 2000 Customer Wallet Liability
```

A reversal credit is created once; repeated reconciliation cannot double-credit.

## State machine

```text
pending → processing → successful
                    → failed
                    → unknown → successful
                              → failed
successful → reversed
```

- A timeout or transport error always becomes `unknown`.
- `unknown` never releases funds automatically.
- Reconciliation queries the original reference and applies the bank result.
- A payout is never re-submitted automatically.
- Only a confirmed failure or reversal releases the reservation.
- There is no manual admin “mark successful” action.

## Ledger and idempotency

- Payout reference: `WPO-YYYYMMDD-XXXXXXXX`
- Idempotency key is unique per request.
- Wallet reservation, journal entries and refunds use the payout reference as the idempotency key.
- Wallet rows and payout rows are locked inside database transactions.
- A second request with the same idempotency key returns the original payout without debiting again.
- Concurrent requests cannot overdraw because the wallet row is locked and the available balance is re-checked.

## API

Customer:

```text
GET  /api/customer/payouts/config
GET  /api/customer/payouts/banks
POST /api/customer/payouts/name-enquiry
GET  /api/customer/payouts
POST /api/customer/payouts
GET  /api/customer/payouts/{payout}
POST /api/customer/payouts/{payout}/refresh
```

Staff (`reports.view`):

```text
GET  /api/admin/payouts
GET  /api/admin/payouts/{payout}
POST /api/admin/payouts/{payout}/reconcile
```

Admin responses contain redacted provider payloads and a full audit trail. There is no unrestricted success action.

## Environment variables

```dotenv
WEMA_PAYOUT_ENABLED=false
WEMA_PAYOUT_VERIFIED=false
WEMA_PAYOUT_MOCK=false
WEMA_PAYOUT_BASE_URL=
WEMA_PAYOUT_USERNAME=
WEMA_PAYOUT_PASSWORD=
WEMA_PAYOUT_VENDOR_ID=
WEMA_PAYOUT_ENCRYPTION_KEY=
WEMA_PAYOUT_IV=
WEMA_PAYOUT_KEY_ENCODING=raw
WEMA_PAYOUT_ENCRYPT_FIELDS=password
WEMA_PAYOUT_DECRYPT_RESPONSE=false
WEMA_PAYOUT_ENVIRONMENT=sandbox
WEMA_PAYOUT_CURRENCY=NGN
WEMA_PAYOUT_TIMEOUT=30
WEMA_PAYOUT_TOKEN_TTL=3000
WEMA_PAYOUT_MIN_AMOUNT=100.00
WEMA_PAYOUT_MAX_AMOUNT=1000000.00
WEMA_PAYOUT_FEE=0.00
```

`WEMA_PAYOUT_MOCK=true` is local-only and is refused in production. It simulates bank listing, name enquiry, success, decline and timeout so the full state machine can be tested without real money.

## Encryption

`app/Services/Payout/AesCbc.php` implements AES/CBC with PKCS#5/PKCS#7 padding:

- key lengths: 16, 24 or 32 bytes
- 16-byte IV
- raw or base64 key/IV encoding
- base64 output
- no secrets are logged

The exact fields Wema expects to be encrypted are not confirmed. `WEMA_PAYOUT_ENCRYPT_FIELDS` defaults to `password`; it must be checked against the official spec.

## Tests

`backend/tests/Feature/PayoutTest.php` covers:

- successful payout and ledger settlement
- failed payout and wallet refund
- timeout → unknown, then reconciliation success
- unknown → failed release
- duplicate idempotency
- insufficient balance
- transaction PIN
- customer isolation
- admin filtering and reconciliation
- reversal without double credit
- concurrent-style overdraw prevention
- disabled provider
- bank list and name enquiry
- AES round-trip and key validation

`backend/tests/Feature/WemaPayoutClientTest.php` covers:

- authentication token caching
- token refresh after 401
- bank listing
- name enquiry

Full backend suite: **79 passed, 480 assertions**.

## Sandbox testing

```dotenv
WEMA_PAYOUT_ENABLED=true
WEMA_PAYOUT_VERIFIED=false
WEMA_PAYOUT_MOCK=true
```

Then use the customer app:

- amount: any value within the configured limits
- bank: any listed bank
- account ending `0000`: simulated decline
- account ending `9999`: simulated timeout / unknown
- any other account: simulated success

The customer can reconcile an unknown payout from the withdrawal screen. Admin can reconcile from **Finance → Payouts**.

## Enabling live payouts

1. Obtain the official Wema Merchant Payout specification and confirm:
   - authentication request/response
   - token TTL and refresh behaviour
   - AES mode, key/IV encoding and exact encrypted fields
   - bank-list, name-enquiry, transfer, status and balance payloads
   - success/failure/unknown/reversal codes
   - limits, fees and settlement timing
2. Correct `WemaPayoutClient` field names and response mapping.
3. Set sandbox credentials and `WEMA_PAYOUT_VERIFIED=true`, `WEMA_PAYOUT_MOCK=false`.
4. Run a small sandbox transfer and verify:
   - wallet reservation
   - bank reference
   - status reconciliation
   - ledger trial balance
   - failure/reversal handling
5. Obtain written confirmation that Budget S is approved for Wema Merchant Payouts, that the funding account is authorised for customer withdrawals, and that the required regulatory permissions and limits are in place.
6. Only then set production credentials and enable live payouts.

## Onboarding requirements

- Wema merchant payout approval
- production vendor ID and credentials
- approved funding/settlement account
- transaction limits and fee schedule
- payout API schema and sandbox access
- reversal and dispute process
- regulatory authorization for customer withdrawals
- reconciliation/settlement reporting contact

## Deployment

The payout credentials are server-side only. They must never be placed in the frontend, APK, Cloudflare Pages variables or browser code. The existing Cloudflare Worker proxies `/api` to Laravel; no new infrastructure is required.
