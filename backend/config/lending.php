<?php

return [
    'currency' => 'NGN',
    'currency_symbol' => '₦',
    'defaults' => [
        'monthly_interest_rate' => '0.0600',
        'insurance_rate' => '0.0500',
        'annual_charge_rate' => '0.0500',
        'security_deposit_rate' => '0.1000',
        'repayment_frequency' => 'monthly',
        'deposit_withheld_from_principal' => true,
    ],
    'limits' => [
        'min_principal' => 10000,
        'max_principal' => 50000000,
        'min_months' => 1,
        'max_months' => 60,
    ],
    'reminders' => [
        'offsets' => [7, 3, 1, 0, -1, -7, -14, -30],
        'channels' => ['in_app', 'email', 'sms'],
    ],
    'ai' => [
        'provider' => env('AI_PROVIDER', 'rules'),
        'ollama_url' => env('OLLAMA_URL', 'http://127.0.0.1:11434'),
        'ollama_model' => env('OLLAMA_MODEL', 'llama3.2:3b'),
        'timeout' => (int) env('AI_TIMEOUT', 8),
    ],
];
