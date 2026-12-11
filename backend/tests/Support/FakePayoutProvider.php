<?php

namespace Tests\Support;

use App\Models\PayoutRequest;
use App\Services\Payout\PayoutProvider;
use App\Services\Payout\PayoutResult;

class FakePayoutProvider implements PayoutProvider
{
    public bool $enabled = true;

    public PayoutResult $nextTransfer;

    public PayoutResult $nextStatus;

    public int $transferCalls = 0;

    public int $statusCalls = 0;

    /** @var array<int, array{code:string,name:string}> */
    public array $banks = [
        ['code' => '035', 'name' => 'Wema Bank'],
        ['code' => '044', 'name' => 'Access Bank'],
    ];

    public function __construct()
    {
        $this->nextTransfer = PayoutResult::successful('FAKE-REF', 'Transfer successful.', ['fake' => true], '00');
        $this->nextStatus = PayoutResult::successful('FAKE-REF', 'Transfer successful.', ['fake' => true], '00');
    }

    public function name(): string
    {
        return 'fake';
    }

    public function enabled(): bool
    {
        return $this->enabled;
    }

    public function banks(): array
    {
        return $this->banks;
    }

    public function nameEnquiry(string $bankCode, string $accountNumber): array
    {
        return [
            'bank_code' => $bankCode,
            'bank_name' => collect($this->banks)->firstWhere('code', $bankCode)['name'] ?? 'Bank',
            'account_number' => $accountNumber,
            'account_name' => 'TEST ACCOUNT '.substr($accountNumber, -4),
        ];
    }

    public function transfer(PayoutRequest $payout): PayoutResult
    {
        $this->transferCalls++;

        return $this->nextTransfer;
    }

    public function status(PayoutRequest $payout): PayoutResult
    {
        $this->statusCalls++;

        return $this->nextStatus;
    }

    public function balance(): ?array
    {
        return ['available' => '1000000.00', 'currency' => 'NGN', 'fake' => true];
    }
}
