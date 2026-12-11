<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Wema Merchant Payout API
    |--------------------------------------------------------------------------
    | The public ALATPay developer portal does not expose the payout schema.
    | Live calls stay disabled until WEMA_PAYOUT_VERIFIED=true and the exact
    | payload/encryption fields have been confirmed against the official spec.
    |
    | WEMA_PAYOUT_MOCK=true is for local UI/state-machine testing only.
    */
    'enabled' => env('WEMA_PAYOUT_ENABLED', false),
    'verified' => env('WEMA_PAYOUT_VERIFIED', false),
    'mock' => env('WEMA_PAYOUT_MOCK', false),
    'base_url' => env('WEMA_PAYOUT_BASE_URL'),
    'username' => env('WEMA_PAYOUT_USERNAME'),
    'password' => env('WEMA_PAYOUT_PASSWORD'),
    'vendor_id' => env('WEMA_PAYOUT_VENDOR_ID'),
    'encryption_key' => env('WEMA_PAYOUT_ENCRYPTION_KEY'),
    'iv' => env('WEMA_PAYOUT_IV'),
    'key_encoding' => env('WEMA_PAYOUT_KEY_ENCODING', 'raw'),
    'encrypt_fields' => array_values(array_filter(array_map('trim', explode(',', (string) env('WEMA_PAYOUT_ENCRYPT_FIELDS', 'password'))))),
    'decrypt_response' => env('WEMA_PAYOUT_DECRYPT_RESPONSE', false),
    'environment' => env('WEMA_PAYOUT_ENVIRONMENT', 'sandbox'),
    'currency' => env('WEMA_PAYOUT_CURRENCY', 'NGN'),
    'timeout' => (int) env('WEMA_PAYOUT_TIMEOUT', 30),
    'token_ttl' => (int) env('WEMA_PAYOUT_TOKEN_TTL', 3000),
    'min_amount' => env('WEMA_PAYOUT_MIN_AMOUNT', '100.00'),
    'max_amount' => env('WEMA_PAYOUT_MAX_AMOUNT', '1000000.00'),
    'fee' => env('WEMA_PAYOUT_FEE', '0.00'),

    'paths' => [
        'auth' => env('WEMA_PAYOUT_AUTH_PATH', '/api/Authentication/authenticate'),
        'banks' => env('WEMA_PAYOUT_BANKS_PATH', '/api/WMServices/GetNIPBanks'),
        'name_enquiry' => env('WEMA_PAYOUT_NAME_ENQUIRY_PATH', '/api/WMServices/NIPNameEnquiry'),
        'transfer' => env('WEMA_PAYOUT_TRANSFER_PATH', '/api/WMServices/NIPFundTransfer'),
        'status' => env('WEMA_PAYOUT_STATUS_PATH', '/api/GetTransactionStatus'),
        'balance' => env('WEMA_PAYOUT_BALANCE_PATH'),
    ],
];
