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
];
