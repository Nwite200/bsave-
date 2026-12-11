<?php

namespace App\Services\Payout;

use App\Models\PayoutRequest;

class WemaPayoutProvider implements PayoutProvider
{
    public function __construct(private readonly WemaPayoutClient $client) {}

    public function name(): string
    {
        return 'wema';
    }

    public function enabled(): bool
    {
        if (! (bool) config('wema_payout.enabled')) {
            return false;
        }

        if ($this->mock()) {
            return true;
        }

        return (bool) config('wema_payout.verified') && $this->client->configured();
    }

    /**
     * @return array<int, array{code:string,name:string}>
     */
    public function banks(): array
    {
        $this->assertEnabled();

        if ($this->mock()) {
            return [
                ['code' => '035', 'name' => 'Wema Bank'],
                ['code' => '044', 'name' => 'Access Bank'],
                ['code' => '058', 'name' => 'Guaranty Trust Bank'],
                ['code' => '011', 'name' => 'First Bank of Nigeria'],
                ['code' => '057', 'name' => 'Zenith Bank'],
                ['code' => '033', 'name' => 'United Bank for Africa'],
                ['code' => '070', 'name' => 'Fidelity Bank'],
                ['code' => '232', 'name' => 'Sterling Bank'],
            ];
        }

        return $this->client->banks();
    }

    /**
     * @return array{bank_code:string,bank_name:string,account_number:string,account_name:string}
     */
    public function nameEnquiry(string $bankCode, string $accountNumber): array
    {
        $this->assertEnabled();

        if ($this->mock()) {
            return [
                'bank_code' => $bankCode,
                'bank_name' => $this->bankName($bankCode),
                'account_number' => $accountNumber,
                'account_name' => 'TEST ACCOUNT '.substr($accountNumber, -4),
            ];
        }

        return $this->client->nameEnquiry($bankCode, $accountNumber);
    }

    public function transfer(PayoutRequest $payout): PayoutResult
    {
        $this->assertEnabled();

        if ($this->mock()) {
            if (str_ends_with($payout->account_number, '0000')) {
                return PayoutResult::failed('Simulated bank decline.', ['mock' => true], 'MOCK_DECLINED');
            }
            if (str_ends_with($payout->account_number, '9999')) {
                return PayoutResult::unknown('Simulated timeout. Reconcile to confirm.', ['mock' => true], 'MOCK_TIMEOUT');
            }

            return PayoutResult::successful('MOCK-'.$payout->reference, 'Simulated transfer successful.', ['mock' => true], '00');
        }

        return $this->client->transfer($payout);
    }

    public function status(PayoutRequest $payout): PayoutResult
    {
        $this->assertEnabled();

        if ($this->mock()) {
            if (str_ends_with($payout->account_number, '0000')) {
                return PayoutResult::failed('Simulated bank decline.', ['mock' => true], 'MOCK_DECLINED');
            }

            return PayoutResult::successful('MOCK-'.$payout->reference, 'Simulated transfer successful.', ['mock' => true], '00');
        }

        return $this->client->status($payout);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function balance(): ?array
    {
        $this->assertEnabled();

        if ($this->mock()) {
            return ['available' => '1000000.00', 'currency' => 'NGN', 'mock' => true];
        }

        return $this->client->balance();
    }

    private function assertEnabled(): void
    {
        if (! $this->enabled()) {
            throw new PayoutProviderException(
                (bool) config('wema_payout.mock')
                    ? 'Wema payouts are not enabled.'
                    : 'Wema payouts are not verified yet. Confirm the official payout specification and credentials before enabling live payouts.',
                false,
                'PAYOUT_NOT_ENABLED',
            );
        }
    }

    private function mock(): bool
    {
        return (bool) config('wema_payout.mock') && ! app()->environment('production');
    }

    private function bankName(string $code): string
    {
        foreach ($this->banks() as $bank) {
            if ($bank['code'] === $code) {
                return $bank['name'];
            }
        }

        return 'Wema Bank';
    }
}
