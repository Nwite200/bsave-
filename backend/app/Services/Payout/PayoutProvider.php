<?php

namespace App\Services\Payout;

use App\Models\PayoutRequest;

interface PayoutProvider
{
    public function name(): string;

    public function enabled(): bool;

    /**
     * @return array<int, array{code:string,name:string}>
     */
    public function banks(): array;

    /**
     * @return array{bank_code:string,bank_name:string,account_number:string,account_name:string}
     */
    public function nameEnquiry(string $bankCode, string $accountNumber): array;

    public function transfer(PayoutRequest $payout): PayoutResult;

    public function status(PayoutRequest $payout): PayoutResult;

    /**
     * @return array<string, mixed>|null
     */
    public function balance(): ?array;
}
