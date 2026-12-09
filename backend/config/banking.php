<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Banking mode
    |--------------------------------------------------------------------------
    | sandbox  - full customer journey against an internal test ledger.
    | disabled - banking endpoints return 423 until a partner is configured.
    |
    | Sandbox is forced off in production. A live partner adapter must be
    | implemented and reviewed before any real money movement is enabled.
    */
    'mode' => env('BANKING_MODE', env('APP_ENV') === 'production' ? 'disabled' : 'sandbox'),

    'sandbox' => [
        'label' => 'Sandbox banking',
        'currency' => 'NGN',
        'max_deposit' => '1000000.00',
        'max_withdrawal' => '1000000.00',
        'max_transfer' => '1000000.00',
        'max_bill' => '1000000.00',
        'max_balance' => '5000000.00',
        'account_prefix' => 'SBX',
    ],

    'partner' => [
        'name' => env('BANKING_PARTNER_NAME'),
        'driver' => env('BANKING_PARTNER_DRIVER', 'null'),
        'environment' => env('BANKING_PARTNER_ENV', 'sandbox'),
    ],

    /*
    |--------------------------------------------------------------------------
    | VIP Investment (sandbox simulation)
    |--------------------------------------------------------------------------
    | Fixed-term simulated product: a simple monthly return on the principal
    | for 12 months, with the principal returned at maturity. Sandbox only.
    */
    'vip_investment' => [
        'enabled' => env('VIP_INVESTMENT_ENABLED', true),
        'label' => 'VIP Investment',
        'monthly_rate' => (float) env('VIP_INVESTMENT_MONTHLY_RATE', 0.025),
        'tenor_months' => (int) env('VIP_INVESTMENT_TENOR_MONTHS', 12),
        'min_amount' => env('VIP_INVESTMENT_MIN_AMOUNT', '50000.00'),
        'max_amount' => env('VIP_INVESTMENT_MAX_AMOUNT', '5000000.00'),
        'requires_verified_kyc' => env('VIP_INVESTMENT_REQUIRES_KYC', true),
    ],
];
