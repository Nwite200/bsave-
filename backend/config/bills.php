<?php

/*
|--------------------------------------------------------------------------
| Sandbox bill-payment catalog
|--------------------------------------------------------------------------
| Providers and plans are configuration, not live integrations. Every
| payment is simulated, debits the sandbox wallet and is labelled as such.
| Replace this catalog with an aggregator adapter (Paystack, Flutterwave,
| Baxi, VTPass) before enabling live bill payments.
*/

$openAmount = ['amount_type' => 'open', 'min' => 500, 'max' => 100000];
$airtimeAmount = ['amount_type' => 'open', 'min' => 50, 'max' => 50000];

return [
    'categories' => [
        [
            'key' => 'electricity',
            'name' => 'Electricity',
            'icon' => 'zap',
            'description' => 'Prepaid tokens and postpaid meter payments.',
            'providers' => [
                ['code' => 'ikeja-electric', 'name' => 'Ikeja Electric', 'short' => 'IKEDC', 'color' => '#0b6e4f', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'eko-electric', 'name' => 'Eko Electricity', 'short' => 'EKEDC', 'color' => '#0e4c92', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'abuja-electric', 'name' => 'Abuja Electricity', 'short' => 'AEDC', 'color' => '#1f6fb2', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'ibadan-electric', 'name' => 'Ibadan Electricity', 'short' => 'IBEDC', 'color' => '#c2410c', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'enugu-electric', 'name' => 'Enugu Electricity', 'short' => 'EEDC', 'color' => '#7c3aed', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'benin-electric', 'name' => 'Benin Electricity', 'short' => 'BEDC', 'color' => '#b91c1c', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'ph-electric', 'name' => 'Port Harcourt Electricity', 'short' => 'PHED', 'color' => '#0f766e', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'kano-electric', 'name' => 'Kano Electricity', 'short' => 'KEDCO', 'color' => '#15803d', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'kaduna-electric', 'name' => 'Kaduna Electric', 'short' => 'KAEDCO', 'color' => '#a16207', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'jos-electric', 'name' => 'Jos Electricity', 'short' => 'JED', 'color' => '#0369a1', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'yola-electric', 'name' => 'Yola Electricity', 'short' => 'YEDC', 'color' => '#4d7c0f', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
                ['code' => 'aba-power', 'name' => 'Aba Power', 'short' => 'ABA', 'color' => '#0f766e', 'identifier' => 'meter', 'identifier_label' => 'Meter number', 'amount_type' => 'open', 'min' => 500, 'max' => 100000, 'meter_types' => ['prepaid', 'postpaid']],
            ],
        ],
        [
            'key' => 'airtime',
            'name' => 'Airtime',
            'icon' => 'smartphone',
            'description' => 'Instant mobile recharge for every network.',
            'providers' => [
                ['code' => 'mtn-airtime', 'name' => 'MTN', 'short' => 'MTN', 'color' => '#f9c300', 'identifier' => 'phone', 'identifier_label' => 'Phone number', ...$airtimeAmount],
                ['code' => 'airtel-airtime', 'name' => 'Airtel', 'short' => 'AIRTEL', 'color' => '#e40000', 'identifier' => 'phone', 'identifier_label' => 'Phone number', ...$airtimeAmount],
                ['code' => 'glo-airtime', 'name' => 'Glo', 'short' => 'GLO', 'color' => '#00a651', 'identifier' => 'phone', 'identifier_label' => 'Phone number', ...$airtimeAmount],
                ['code' => '9mobile-airtime', 'name' => '9mobile', 'short' => '9MOBILE', 'color' => '#006f51', 'identifier' => 'phone', 'identifier_label' => 'Phone number', ...$airtimeAmount],
            ],
        ],
        [
            'key' => 'data',
            'name' => 'Data',
            'icon' => 'wifi',
            'description' => 'Monthly data bundles for all networks.',
            'providers' => [
                ['code' => 'mtn-data', 'name' => 'MTN Data', 'short' => 'MTN', 'color' => '#f9c300', 'identifier' => 'phone', 'identifier_label' => 'Phone number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'mtn-1gb', 'name' => '1GB', 'amount' => 1000, 'validity' => '30 days'],
                    ['code' => 'mtn-2gb', 'name' => '2GB', 'amount' => 1500, 'validity' => '30 days'],
                    ['code' => 'mtn-5gb', 'name' => '5GB', 'amount' => 3500, 'validity' => '30 days'],
                    ['code' => 'mtn-10gb', 'name' => '10GB', 'amount' => 6000, 'validity' => '30 days'],
                ]],
                ['code' => 'airtel-data', 'name' => 'Airtel Data', 'short' => 'AIRTEL', 'color' => '#e40000', 'identifier' => 'phone', 'identifier_label' => 'Phone number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'airtel-1-5gb', 'name' => '1.5GB', 'amount' => 1000, 'validity' => '30 days'],
                    ['code' => 'airtel-3gb', 'name' => '3GB', 'amount' => 1500, 'validity' => '30 days'],
                    ['code' => 'airtel-6gb', 'name' => '6GB', 'amount' => 2500, 'validity' => '30 days'],
                    ['code' => 'airtel-10gb', 'name' => '10GB', 'amount' => 4000, 'validity' => '30 days'],
                ]],
                ['code' => 'glo-data', 'name' => 'Glo Data', 'short' => 'GLO', 'color' => '#00a651', 'identifier' => 'phone', 'identifier_label' => 'Phone number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'glo-1-35gb', 'name' => '1.35GB', 'amount' => 500, 'validity' => '14 days'],
                    ['code' => 'glo-2-9gb', 'name' => '2.9GB', 'amount' => 1000, 'validity' => '30 days'],
                    ['code' => 'glo-5-8gb', 'name' => '5.8GB', 'amount' => 2000, 'validity' => '30 days'],
                    ['code' => 'glo-10gb', 'name' => '10GB', 'amount' => 3500, 'validity' => '30 days'],
                ]],
                ['code' => '9mobile-data', 'name' => '9mobile Data', 'short' => '9MOBILE', 'color' => '#006f51', 'identifier' => 'phone', 'identifier_label' => 'Phone number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => '9mobile-1gb', 'name' => '1GB', 'amount' => 500, 'validity' => '30 days'],
                    ['code' => '9mobile-1-5gb', 'name' => '1.5GB', 'amount' => 1000, 'validity' => '30 days'],
                    ['code' => '9mobile-4-5gb', 'name' => '4.5GB', 'amount' => 2000, 'validity' => '30 days'],
                    ['code' => '9mobile-11gb', 'name' => '11GB', 'amount' => 4000, 'validity' => '30 days'],
                ]],
            ],
        ],
        [
            'key' => 'tv',
            'name' => 'TV',
            'icon' => 'tv',
            'description' => 'Cable and streaming subscriptions.',
            'providers' => [
                ['code' => 'dstv', 'name' => 'DStv', 'short' => 'DSTV', 'color' => '#0057a8', 'identifier' => 'smartcard', 'identifier_label' => 'Smartcard / IUC number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'dstv-padi', 'name' => 'Padi', 'amount' => 4400, 'validity' => '1 month'],
                    ['code' => 'dstv-yanga', 'name' => 'Yanga', 'amount' => 6000, 'validity' => '1 month'],
                    ['code' => 'dstv-confam', 'name' => 'Confam', 'amount' => 11000, 'validity' => '1 month'],
                    ['code' => 'dstv-compact', 'name' => 'Compact', 'amount' => 19000, 'validity' => '1 month'],
                    ['code' => 'dstv-compact-plus', 'name' => 'Compact Plus', 'amount' => 30000, 'validity' => '1 month'],
                    ['code' => 'dstv-premium', 'name' => 'Premium', 'amount' => 44500, 'validity' => '1 month'],
                ]],
                ['code' => 'gotv', 'name' => 'GOtv', 'short' => 'GOTV', 'color' => '#00a651', 'identifier' => 'smartcard', 'identifier_label' => 'IUC number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'gotv-smallie', 'name' => 'Smallie', 'amount' => 1900, 'validity' => '1 month'],
                    ['code' => 'gotv-jinja', 'name' => 'Jinja', 'amount' => 3900, 'validity' => '1 month'],
                    ['code' => 'gotv-jolli', 'name' => 'Jolli', 'amount' => 5700, 'validity' => '1 month'],
                    ['code' => 'gotv-max', 'name' => 'Max', 'amount' => 8500, 'validity' => '1 month'],
                    ['code' => 'gotv-supa', 'name' => 'Supa', 'amount' => 11400, 'validity' => '1 month'],
                ]],
                ['code' => 'startimes', 'name' => 'StarTimes', 'short' => 'STAR', 'color' => '#e31e24', 'identifier' => 'smartcard', 'identifier_label' => 'Smartcard number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'startimes-nova', 'name' => 'Nova', 'amount' => 1900, 'validity' => '1 month'],
                    ['code' => 'startimes-basic', 'name' => 'Basic', 'amount' => 3700, 'validity' => '1 month'],
                    ['code' => 'startimes-smart', 'name' => 'Smart', 'amount' => 4700, 'validity' => '1 month'],
                    ['code' => 'startimes-classic', 'name' => 'Classic', 'amount' => 5700, 'validity' => '1 month'],
                    ['code' => 'startimes-super', 'name' => 'Super', 'amount' => 9800, 'validity' => '1 month'],
                ]],
                ['code' => 'showmax', 'name' => 'Showmax', 'short' => 'SHOWMAX', 'color' => '#e50914', 'identifier' => 'account', 'identifier_label' => 'Showmax account email or ID', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'showmax-entertainment', 'name' => 'Entertainment', 'amount' => 3200, 'validity' => '1 month'],
                    ['code' => 'showmax-premier-league', 'name' => 'Premier League', 'amount' => 4500, 'validity' => '1 month'],
                    ['code' => 'showmax-full', 'name' => 'Full', 'amount' => 6500, 'validity' => '1 month'],
                ]],
            ],
        ],
        [
            'key' => 'internet',
            'name' => 'Internet',
            'icon' => 'globe',
            'description' => 'Broadband and home internet renewals.',
            'providers' => [
                ['code' => 'smile', 'name' => 'Smile', 'short' => 'SMILE', 'color' => '#00a99d', 'identifier' => 'account', 'identifier_label' => 'Smile account ID or phone', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'smile-10gb', 'name' => '10GB', 'amount' => 3500, 'validity' => '30 days'],
                    ['code' => 'smile-25gb', 'name' => '25GB', 'amount' => 7000, 'validity' => '30 days'],
                    ['code' => 'smile-50gb', 'name' => '50GB', 'amount' => 12000, 'validity' => '30 days'],
                ]],
                ['code' => 'spectranet', 'name' => 'Spectranet', 'short' => 'SPECTRA', 'color' => '#f15a24', 'identifier' => 'account', 'identifier_label' => 'Spectranet account ID', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'spectranet-15gb', 'name' => '15GB', 'amount' => 6000, 'validity' => '30 days'],
                    ['code' => 'spectranet-40gb', 'name' => '40GB', 'amount' => 12000, 'validity' => '30 days'],
                    ['code' => 'spectranet-100gb', 'name' => '100GB', 'amount' => 25000, 'validity' => '30 days'],
                ]],
                ['code' => 'ipnx', 'name' => 'ipNX', 'short' => 'IPNX', 'color' => '#6a1b9a', 'identifier' => 'account', 'identifier_label' => 'ipNX account number', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'ipnx-15mbps', 'name' => '15 Mbps', 'amount' => 18500, 'validity' => '1 month'],
                    ['code' => 'ipnx-25mbps', 'name' => '25 Mbps', 'amount' => 25000, 'validity' => '1 month'],
                    ['code' => 'ipnx-50mbps', 'name' => '50 Mbps', 'amount' => 40000, 'validity' => '1 month'],
                ]],
                ['code' => 'fiberone', 'name' => 'FiberOne', 'short' => 'FIBER1', 'color' => '#0e7490', 'identifier' => 'account', 'identifier_label' => 'FiberOne account ID', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'fiberone-10mbps', 'name' => '10 Mbps', 'amount' => 15000, 'validity' => '1 month'],
                    ['code' => 'fiberone-20mbps', 'name' => '20 Mbps', 'amount' => 20000, 'validity' => '1 month'],
                    ['code' => 'fiberone-50mbps', 'name' => '50 Mbps', 'amount' => 35000, 'validity' => '1 month'],
                ]],
                ['code' => 'starlink', 'name' => 'Starlink', 'short' => 'STARLINK', 'color' => '#111827', 'identifier' => 'account', 'identifier_label' => 'Starlink account ID', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'starlink-residential', 'name' => 'Residential', 'amount' => 38000, 'validity' => '1 month'],
                    ['code' => 'starlink-roam', 'name' => 'Roam', 'amount' => 76000, 'validity' => '1 month'],
                ]],
                ['code' => 'tizeti', 'name' => 'Tizeti', 'short' => 'TIZETI', 'color' => '#2563eb', 'identifier' => 'account', 'identifier_label' => 'Tizeti account or phone', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'tizeti-30d', 'name' => 'Unlimited · 30 days', 'amount' => 12000, 'validity' => '30 days'],
                    ['code' => 'tizeti-60d', 'name' => 'Unlimited · 60 days', 'amount' => 22000, 'validity' => '60 days'],
                ]],
                ['code' => 'cobranet', 'name' => 'Cobranet', 'short' => 'COBRA', 'color' => '#0d9488', 'identifier' => 'account', 'identifier_label' => 'Cobranet account ID', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'cobranet-15mbps', 'name' => '15 Mbps', 'amount' => 16500, 'validity' => '1 month'],
                    ['code' => 'cobranet-30mbps', 'name' => '30 Mbps', 'amount' => 27000, 'validity' => '1 month'],
                ]],
                ['code' => 'swift', 'name' => 'Swift', 'short' => 'SWIFT', 'color' => '#ea580c', 'identifier' => 'account', 'identifier_label' => 'Swift account ID', 'amount_type' => 'plan', 'plans' => [
                    ['code' => 'swift-20gb', 'name' => '20GB', 'amount' => 8000, 'validity' => '30 days'],
                    ['code' => 'swift-60gb', 'name' => '60GB', 'amount' => 18000, 'validity' => '30 days'],
                ]],
            ],
        ],
        [
            'key' => 'water',
            'name' => 'Water',
            'icon' => 'droplets',
            'description' => 'State water board account payments.',
            'providers' => [
                ['code' => 'lagos-water', 'name' => 'Lagos Water', 'short' => 'LWC', 'color' => '#0284c7', 'identifier' => 'account', 'identifier_label' => 'Water account number', ...$openAmount],
                ['code' => 'fct-water', 'name' => 'FCT Water Board', 'short' => 'FCT', 'color' => '#0369a1', 'identifier' => 'account', 'identifier_label' => 'Water account number', ...$openAmount],
                ['code' => 'kaduna-water', 'name' => 'Kaduna Water', 'short' => 'KADSWAC', 'color' => '#0891b2', 'identifier' => 'account', 'identifier_label' => 'Water account number', ...$openAmount],
                ['code' => 'rivers-water', 'name' => 'Rivers Water', 'short' => 'RIVWATER', 'color' => '#0e7490', 'identifier' => 'account', 'identifier_label' => 'Water account number', ...$openAmount],
            ],
        ],
        [
            'key' => 'education',
            'name' => 'Education',
            'icon' => 'graduation',
            'description' => 'Exam result-checker and registration PINs.',
            'providers' => [
                ['code' => 'waec', 'name' => 'WAEC', 'short' => 'WAEC', 'color' => '#166534', 'identifier' => 'phone', 'identifier_label' => 'Phone number for PIN delivery', 'amount_type' => 'plan', 'token' => true, 'plans' => [
                    ['code' => 'waec-result', 'name' => 'Result checker PIN', 'amount' => 3500, 'validity' => '1 use'],
                ]],
                ['code' => 'neco', 'name' => 'NECO', 'short' => 'NECO', 'color' => '#1d4ed8', 'identifier' => 'phone', 'identifier_label' => 'Phone number for PIN delivery', 'amount_type' => 'plan', 'token' => true, 'plans' => [
                    ['code' => 'neco-result', 'name' => 'Result checker PIN', 'amount' => 3500, 'validity' => '1 use'],
                ]],
                ['code' => 'jamb', 'name' => 'JAMB', 'short' => 'JAMB', 'color' => '#7c3aed', 'identifier' => 'phone', 'identifier_label' => 'Phone number for PIN delivery', 'amount_type' => 'plan', 'token' => true, 'plans' => [
                    ['code' => 'jamb-epin', 'name' => 'UTME ePIN', 'amount' => 7700, 'validity' => '1 use'],
                ]],
                ['code' => 'nabteb', 'name' => 'NABTEB', 'short' => 'NABTEB', 'color' => '#b45309', 'identifier' => 'phone', 'identifier_label' => 'Phone number for PIN delivery', 'amount_type' => 'plan', 'token' => true, 'plans' => [
                    ['code' => 'nabteb-result', 'name' => 'Result checker PIN', 'amount' => 3500, 'validity' => '1 use'],
                ]],
            ],
        ],
    ],
];
