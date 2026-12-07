<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Identity verification mode
    |--------------------------------------------------------------------------
    | sandbox  - validate format, capture consent, fingerprint and selfie, then
    |            queue manual review. No BVN/NIN database lookup is performed.
    | disabled - identity submission is rejected.
    | live     - requires an eligible BVN/NIN and liveness provider integration.
    |
    | Sandbox is forced off in production. Budget S must never claim a live
    | identity check when no provider response exists.
    */
    'mode' => env('IDENTITY_MODE', env('APP_ENV') === 'production' ? 'disabled' : 'sandbox'),

    'provider' => [
        'name' => env('IDENTITY_PROVIDER_NAME'),
        'driver' => env('IDENTITY_PROVIDER_DRIVER', 'sandbox'),
        'base_url' => env('IDENTITY_PROVIDER_BASE_URL'),
    ],

    'limits' => [
        'selfie_kb' => 5120,
        'max_attempts_per_hour' => 5,
    ],
];
