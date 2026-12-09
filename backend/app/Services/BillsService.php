<?php

namespace App\Services;

use App\Models\BillPayment;
use App\Models\Customer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BillsService
{
    private const TARIFF_PER_KWH = '68.50';

    public function __construct(
        private readonly SandboxBankingService $banking,
        private readonly NotificationService $notifications,
    ) {}

    /**
     * @return array<int, array<string, mixed>>
     */
    public function catalog(): array
    {
        return collect(config('bills.categories', []))
            ->map(fn (array $category) => [
                'key' => $category['key'],
                'name' => $category['name'],
                'icon' => $category['icon'],
                'description' => $category['description'],
                'providers' => collect($category['providers'])->map(function (array $provider) use ($category) {
                    return [
                        ...$provider,
                        'category' => $category['key'],
                        'category_name' => $category['name'],
                    ];
                })->all(),
            ])->all();
    }

    /** @return array{0: array<string, mixed>, 1: array<string, mixed>} */
    public function findProvider(string $code): array
    {
        foreach (config('bills.categories', []) as $category) {
            foreach ($category['providers'] as $provider) {
                if ($provider['code'] === $code) {
                    return [$provider, $category];
                }
            }
        }

        throw ValidationException::withMessages(['provider_code' => 'Select a supported bill provider.']);
    }

    public function validateIdentifier(Customer $customer, array $data): array
    {
        [$provider, $category] = $this->findProvider((string) $data['provider_code']);
        $identifier = $this->normaliseIdentifier($provider, (string) $data['identifier']);
        $meterType = $this->normaliseMeterType($provider, $data['meter_type'] ?? null);

        return [
            'provider_code' => $provider['code'],
            'provider_name' => $provider['name'],
            'category' => $category['key'],
            'category_name' => $category['name'],
            'identifier' => $identifier,
            'identifier_label' => $provider['identifier_label'],
            'meter_type' => $meterType,
            'account_name' => $this->simulatedName($provider['code'].'|'.$identifier),
            'address' => $this->simulatedAddress($category['key'], $provider['code'].'|'.$identifier),
            'verified' => true,
            'sandbox' => true,
        ];
    }

    public function pay(Customer $customer, array $data): array
    {
        [$provider, $category] = $this->findProvider((string) $data['provider_code']);
        $identifier = $this->normaliseIdentifier($provider, (string) $data['identifier']);
        $meterType = $this->normaliseMeterType($provider, $data['meter_type'] ?? null);
        $idempotencyKey = (string) $data['idempotency_key'];

        $existing = BillPayment::where('customer_id', $customer->id)
            ->where('idempotency_key', $idempotencyKey)
            ->first();
        if ($existing) {
            return ['payment' => $existing, 'was_existing' => true];
        }

        [$amount, $plan] = $this->resolveAmount($provider, $data);

        $isPrepaidToken = ($category['key'] === 'electricity' && $meterType === 'prepaid')
            || (bool) ($provider['token'] ?? false);
        $token = $isPrepaidToken ? $this->token() : null;
        $units = $category['key'] === 'electricity' ? bcdiv($amount, self::TARIFF_PER_KWH, 1) : null;
        $planName = $plan['name'] ?? null;
        $customerName = $this->simulatedName($provider['code'].'|'.$identifier);
        $address = $this->simulatedAddress($category['key'], $provider['code'].'|'.$identifier);
        $tariff = $category['key'] === 'electricity' ? self::TARIFF_PER_KWH : null;

        $narration = $this->narration($provider, $category, $meterType, $identifier, $planName);

        return DB::transaction(function () use ($customer, $provider, $category, $identifier, $meterType, $amount, $plan, $planName, $token, $units, $narration, $idempotencyKey, $customerName, $address, $tariff) {
            $raced = BillPayment::where('customer_id', $customer->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($raced) {
                return ['payment' => $raced, 'was_existing' => true];
            }

            $result = $this->banking->payBill(
                $customer,
                $amount,
                'bill:'.$customer->id.':'.$idempotencyKey,
                $provider['name'],
                $identifier,
                $narration,
                ['category' => $category['key'], 'plan_code' => $plan['code'] ?? null],
            );

            $account = $this->banking->accountFor($customer);

            $payment = BillPayment::create([
                'customer_id' => $customer->id,
                'account_id' => $account->id,
                'sandbox_transaction_id' => $result['transaction']->id,
                'reference' => 'BIL-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'idempotency_key' => $idempotencyKey,
                'provider_code' => $provider['code'],
                'provider_name' => $provider['name'],
                'category' => $category['key'],
                'identifier' => $identifier,
                'identifier_label' => $provider['identifier_label'],
                'meter_type' => $meterType,
                'plan_code' => $plan['code'] ?? null,
                'plan_name' => $planName,
                'amount' => $amount,
                'fee' => '0.00',
                'status' => 'completed',
                'token' => $token,
                'units' => $units,
                'customer_name' => $customerName,
                'narration' => $narration,
                'metadata' => [
                    'sandbox' => true,
                    'transaction_reference' => $result['transaction']->reference,
                    'provider_short' => $provider['short'] ?? null,
                    'provider_color' => $provider['color'] ?? null,
                    'meter_type' => $meterType,
                    'token' => $token,
                    'units' => $units,
                    'address' => $address,
                    'tariff' => $tariff,
                ],
                'paid_at' => now(),
            ]);

            AuditLogger::record('bill.payment', "Sandbox bill payment {$payment->reference} · {$provider['name']} · {$amount}", $payment);

            $this->notifications->inApp(
                $customer,
                'Bill payment successful',
                $narration.' · '.number_format((float) $amount, 2).' debited from your sandbox wallet.',
                'bill_payment',
                ['bill_payment_id' => $payment->id, 'reference' => $payment->reference],
            );

            return ['payment' => $payment->fresh(), 'transaction' => $result['transaction'], 'was_existing' => $result['was_existing']];
        });
    }

    public function history(Customer $customer): array
    {
        return $customer->billPayments()
            ->latest()
            ->limit(50)
            ->get()
            ->map(fn (BillPayment $payment) => $this->present($payment))
            ->all();
    }

    public function receipt(Customer $customer, BillPayment $payment): array
    {
        abort_unless($payment->customer_id === $customer->id, 404);

        return $this->present($payment);
    }

    public function present(BillPayment $payment): array
    {
        return [
            'id' => $payment->id,
            'reference' => $payment->reference,
            'provider_code' => $payment->provider_code,
            'provider_name' => $payment->provider_name,
            'provider_short' => $payment->metadata['provider_short'] ?? null,
            'provider_color' => $payment->metadata['provider_color'] ?? null,
            'category' => $payment->category,
            'identifier' => $payment->identifier,
            'identifier_label' => $payment->identifier_label,
            'meter_type' => $payment->meter_type,
            'plan_code' => $payment->plan_code,
            'plan_name' => $payment->plan_name,
            'amount' => $payment->amount,
            'fee' => $payment->fee,
            'status' => $payment->status,
            'token' => $payment->token,
            'units' => $payment->units,
            'address' => $payment->metadata['address'] ?? null,
            'tariff' => $payment->metadata['tariff'] ?? null,
            'customer_name' => $payment->customer_name,
            'narration' => $payment->narration,
            'transaction_reference' => $payment->metadata['transaction_reference'] ?? null,
            'paid_at' => optional($payment->paid_at)->toIso8601String(),
            'created_at' => optional($payment->created_at)->toIso8601String(),
        ];
    }

    /** @return array{0: string, 1: array<string, mixed>|null} */
    private function resolveAmount(array $provider, array $data): array
    {
        if (($provider['amount_type'] ?? 'open') === 'plan') {
            $plan = collect($provider['plans'] ?? [])->firstWhere('code', (string) ($data['plan_code'] ?? ''));
            if (! $plan) {
                throw ValidationException::withMessages(['plan_code' => 'Choose a valid plan.']);
            }

            return [bcadd((string) $plan['amount'], '0', 2), $plan];
        }

        if (! is_numeric($data['amount'] ?? null)) {
            throw ValidationException::withMessages(['amount' => 'Enter a valid amount.']);
        }

        $amount = bcadd((string) $data['amount'], '0', 2);
        $min = (string) ($provider['min'] ?? '1');
        $max = (string) ($provider['max'] ?? '1000000');
        if (bccomp($amount, $min, 2) === -1) {
            throw ValidationException::withMessages(['amount' => 'The minimum for this provider is ₦'.number_format((float) $min, 2).'.']);
        }
        if (bccomp($amount, $max, 2) === 1) {
            throw ValidationException::withMessages(['amount' => 'The maximum for this provider is ₦'.number_format((float) $max, 2).'.']);
        }

        return [$amount, null];
    }

    private function normaliseIdentifier(array $provider, string $value): string
    {
        $value = trim($value);
        if ($value === '') {
            throw ValidationException::withMessages(['identifier' => 'Enter the '.$provider['identifier_label'].'.']);
        }

        return match ($provider['identifier']) {
            'phone' => $this->normalisePhone($value),
            'meter' => $this->digits($value, 10, 13, 'meter number'),
            'smartcard' => $this->digits($value, 10, 12, 'smartcard number'),
            default => $this->normaliseAccount($value),
        };
    }

    private function normalisePhone(string $value): string
    {
        $digits = preg_replace('/\D+/', '', $value) ?? '';
        if (str_starts_with($digits, '234') && strlen($digits) === 13) {
            $digits = '0'.substr($digits, 3);
        }
        if (! preg_match('/^0[789][01]\d{8}$/', $digits)) {
            throw ValidationException::withMessages(['identifier' => 'Enter a valid Nigerian mobile number.']);
        }

        return $digits;
    }

    private function digits(string $value, int $min, int $max, string $label): string
    {
        $digits = preg_replace('/\D+/', '', $value) ?? '';
        if (strlen($digits) < $min || strlen($digits) > $max) {
            throw ValidationException::withMessages(['identifier' => "Enter a valid {$label} ({$min}–{$max} digits)."]);
        }

        return $digits;
    }

    private function normaliseAccount(string $value): string
    {
        if (! preg_match('/^[A-Za-z0-9@._\-]{4,60}$/', $value)) {
            throw ValidationException::withMessages(['identifier' => 'Enter a valid account ID or phone number.']);
        }

        return $value;
    }

    private function normaliseMeterType(array $provider, mixed $meterType): ?string
    {
        if (! isset($provider['meter_types'])) {
            return null;
        }
        $meterType = (string) $meterType;
        if (! in_array($meterType, $provider['meter_types'], true)) {
            throw ValidationException::withMessages(['meter_type' => 'Choose prepaid or postpaid.']);
        }

        return $meterType;
    }

    private function simulatedName(string $seed): string
    {
        $names = [
            'ADAEZE OKAFOR', 'CHINEDU BALOGUN', 'FATIMA YUSUF', 'EMEKA NWOSU',
            'ZAINAB ALI', 'TUNDE ADEYEMI', 'BLESSING EZE', 'IBRAHIM SULE',
        ];

        return $names[abs(crc32($seed)) % count($names)];
    }

    private function simulatedAddress(string $category, string $seed): ?string
    {
        if (! in_array($category, ['electricity', 'water'], true)) {
            return null;
        }
        $addresses = [
            '12 Adeola Odeku Street, Victoria Island, Lagos',
            '8 Aminu Kano Crescent, Wuse II, Abuja',
            '45 Ring Road, Ibadan, Oyo',
            '21 Aba Road, Port Harcourt, Rivers',
            '17 Ahmadu Bello Way, Kaduna',
        ];

        return $addresses[abs(crc32($seed)) % count($addresses)];
    }

    private function narration(array $provider, array $category, ?string $meterType, string $identifier, ?string $planName): string
    {
        if ($planName) {
            return $provider['name'].' · '.$planName.' · '.$identifier;
        }
        if ($category['key'] === 'electricity') {
            return $provider['name'].' '.$meterType.' · '.$identifier;
        }

        return $provider['name'].' · '.$identifier;
    }

    private function token(): string
    {
        $digits = '';
        for ($i = 0; $i < 20; $i++) {
            $digits .= (string) random_int(0, 9);
        }

        return implode('-', str_split($digits, 4));
    }
}
