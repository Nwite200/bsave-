# VIP Investment (sandbox simulation)

## Product terms

| Term | Value |
|---|---|
| Monthly return | **2.5% of principal** (simple, not compounding) |
| Term | **12 months** |
| Principal | Returned in full after the 12th monthly payout |
| Minimum | ₦50,000 |
| Maximum | ₦5,000,000 |
| Eligibility | Customer account with verified KYC |
| Funding source | Sandbox wallet only |
| Early exit | Not available in this version |

Example — ₦1,000,000 invested:

```text
Monthly return     ₦25,000 × 12 = ₦300,000
Principal at end                = ₦1,000,000
Total received                  = ₦1,300,000 (30% simple return)
```

> **This is not a real investment product.** It moves sandbox test funds only.
> Offering returns to the public is a regulated activity. A live version needs
> legal review, approved product terms and a licensed partner before launch.

## Customer experience

- **Money → Invest** or the dashboard VIP banner.
- Start a plan from the sandbox wallet using the transaction PIN.
- View active plans, monthly income, total earned and next payout.
- Plan detail shows all 12 monthly payouts plus the principal repayment.
- Payouts are credited to the wallet and appear in transaction history and receipts.

Routes:

```text
/portal/invest
/portal/invest/:id
```

## Staff experience

**Finance → VIP investments** (`/admin/investments`) shows:

- Active plans, principal held, monthly payout liability and total paid.
- Full investment book with customer, progress and next payout.
- **Run due payouts** — processes every plan whose next payout date has passed.
- **Simulate month** — QA action that brings the next payout forward and pays it immediately.

## Accounting

New ledger accounts:

| Code | Name | Type | Normal balance |
|---|---|---|---|
| `2030` | VIP Investment Liability | liability | credit |
| `5200` | VIP Investment Return Expense | expense | debit |

Journal entries:

```text
Invest principal
  Dr 2000 Customer Wallet Liability
  Cr 2030 VIP Investment Liability

Monthly return
  Dr 5200 VIP Investment Return Expense
  Cr 2000 Customer Wallet Liability

Principal at maturity
  Dr 2030 VIP Investment Liability
  Cr 2000 Customer Wallet Liability
```

Every movement also creates a sandbox wallet transaction and is idempotent.

## Payout processing

A scheduled command runs daily at **06:10 Africa/Lagos**:

```bash
php artisan vip:payouts
```

Catch-up is supported: if the scheduler was offline, each missed month is paid
in order. Payouts are locked and unique per plan/month, so reruns cannot double-pay.

Manual run:

```bash
php artisan vip:payouts
php artisan vip:payouts --as-of=2027-01-31
```

## API

Customer:

```text
GET  /api/customer/vip-investments
POST /api/customer/vip-investments
GET  /api/customer/vip-investments/{investment}
```

Staff (`reports.view`):

```text
GET  /api/admin/vip-investments
POST /api/admin/vip-investments/payouts/run
POST /api/admin/vip-investments/{investment}/advance
```

## Configuration

`backend/config/banking.php`:

```php
'vip_investment' => [
    'enabled' => env('VIP_INVESTMENT_ENABLED', true),
    'monthly_rate' => (float) env('VIP_INVESTMENT_MONTHLY_RATE', 0.025),
    'tenor_months' => (int) env('VIP_INVESTMENT_TENOR_MONTHS', 12),
    'min_amount' => env('VIP_INVESTMENT_MIN_AMOUNT', '50000.00'),
    'max_amount' => env('VIP_INVESTMENT_MAX_AMOUNT', '5000000.00'),
    'requires_verified_kyc' => env('VIP_INVESTMENT_REQUIRES_KYC', true),
],
```

The product is disabled automatically in production and whenever banking mode is
not `sandbox`.

## Tests

`backend/tests/Feature/VipInvestmentTest.php` covers:

- Monthly payout and principal return at maturity.
- Insufficient funds and minimum amount.
- KYC requirement.
- Transaction PIN and idempotency.
- No double payout when the due job is rerun.
- Admin listing and payout actions.

Full backend suite: **56 passed, 334 assertions**.
