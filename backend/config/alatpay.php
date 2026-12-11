<?php

return [
    /*
    |--------------------------------------------------------------------------
    | ALATPay (Wema Bank) collections
    |--------------------------------------------------------------------------
    | ALATPay is the payment-collection partner. It provides each customer with
    | a dedicated static Wema account (static wallet). Incoming transfers are
    | reconciled through the collection-history API and webhooks, then credited
    | to the customer's internal Budget Save wallet ledger.
    |
    | ALATPay does not provide the internal wallet, loans, savings or ledger.
    | Those remain in this application.
    */
    'enabled' => env('ALATPAY_ENABLED', false),
    'base_url' => env('ALATPAY_BASE_URL', 'https://apibox.alatpay.ng'),
    'business_id' => env('ALATPAY_BUSINESS_ID'),
    'secret_key' => env('ALATPAY_SECRET_KEY'),
    'public_key' => env('ALATPAY_PUBLIC_KEY'),
    'webhook_secret' => env('ALATPAY_WEBHOOK_SECRET'),
    'webhook_url' => env('ALATPAY_WEBHOOK_URL', 'https://api.budgetsavebank.com/api/webhooks/alatpay'),
    'static_wallet_type' => (int) env('ALATPAY_STATIC_WALLET_TYPE', 1),
    'bank_name' => env('ALATPAY_BANK_NAME', 'Wema Bank'),
    'bank_code' => env('ALATPAY_BANK_CODE', '035'),
    'timeout' => (int) env('ALATPAY_TIMEOUT', 30),
    'sync_minutes' => (int) env('ALATPAY_SYNC_MINUTES', 5),
    'webhook_ip' => env('ALATPAY_WEBHOOK_IP', '74.178.162.156'),
    // Local-only simulator. Never enable in production.
    'mock' => (bool) env('ALATPAY_MOCK', false),
];
