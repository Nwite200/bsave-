<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\VirtualCard;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class VirtualCardService
{
    public function __construct(private readonly SandboxBankingService $banking) {}

    public function create(Customer $customer, array $data): VirtualCard
    {
        $existing = $customer->virtualCards()->whereIn('status', ['active', 'frozen'])->count();
        if ($existing >= 3) {
            throw ValidationException::withMessages(['card' => 'You can hold up to 3 active virtual cards. Terminate one first.']);
        }

        $brand = in_array($data['brand'] ?? 'visa', ['visa', 'mastercard'], true) ? $data['brand'] : 'visa';
        $design = in_array($data['design'] ?? 'emerald', ['emerald', 'gold', 'ink'], true) ? $data['design'] : 'emerald';
        $name = Str::upper(trim((string) ($data['name_on_card'] ?? $customer->full_name)));
        $name = Str::limit($name !== '' ? $name : 'BUDGET S CUSTOMER', 26, '');
        $limit = bcadd((string) ($data['spend_limit'] ?? '200000'), '0', 2);
        if (bccomp($limit, '1000', 2) === -1 || bccomp($limit, '1000000', 2) === 1) {
            throw ValidationException::withMessages(['spend_limit' => 'Set a card limit between ₦1,000 and ₦1,000,000.']);
        }

        $account = $this->banking->accountFor($customer);
        $pan = $this->generatePan($brand);
        $expiry = now()->addYears(3);

        return DB::transaction(function () use ($customer, $account, $brand, $design, $name, $limit, $pan, $expiry) {
            $card = VirtualCard::create([
                'customer_id' => $customer->id,
                'account_id' => $account->id,
                'reference' => 'VCD-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'name_on_card' => $name,
                'brand' => $brand,
                'design' => $design,
                'pan' => $pan,
                'last4' => substr($pan, -4),
                'expiry_month' => $expiry->format('m'),
                'expiry_year' => $expiry->format('Y'),
                'cvv' => str_pad((string) random_int(0, 999), 3, '0', STR_PAD_LEFT),
                'status' => 'active',
                'spend_limit' => $limit,
                'currency' => 'NGN',
                'metadata' => [
                    'sandbox' => true,
                    'network' => $brand === 'mastercard' ? 'Mastercard' : 'Visa',
                    'design' => $design,
                    'disclosure' => 'Sandbox virtual card. It is not issued by a card network and cannot be used for real purchases.',
                ],
            ]);

            AuditLogger::record('card.created', "Sandbox virtual card {$card->reference} created", $card);

            return $card->fresh();
        });
    }

    public function update(VirtualCard $card, array $data): VirtualCard
    {
        if ($card->status === 'terminated') {
            throw ValidationException::withMessages(['card' => 'This card has been terminated.']);
        }

        if (array_key_exists('status', $data)) {
            $status = $data['status'];
            if (! in_array($status, ['active', 'frozen'], true)) {
                throw ValidationException::withMessages(['status' => 'Choose active or frozen.']);
            }
            $card->update([
                'status' => $status,
                'frozen_at' => $status === 'frozen' ? now() : null,
            ]);
            AuditLogger::record("card.{$status}", "Sandbox virtual card {$card->reference} {$status}", $card);
        }

        if (array_key_exists('spend_limit', $data)) {
            $limit = bcadd((string) $data['spend_limit'], '0', 2);
            if (bccomp($limit, '1000', 2) === -1 || bccomp($limit, '1000000', 2) === 1) {
                throw ValidationException::withMessages(['spend_limit' => 'Set a card limit between ₦1,000 and ₦1,000,000.']);
            }
            $card->update(['spend_limit' => $limit]);
            AuditLogger::record('card.limit_changed', "Sandbox virtual card {$card->reference} limit set to {$limit}", $card);
        }

        return $card->fresh();
    }

    public function terminate(VirtualCard $card): VirtualCard
    {
        if ($card->status === 'terminated') {
            return $card;
        }
        $card->update(['status' => 'terminated', 'terminated_at' => now()]);
        AuditLogger::record('card.terminated', "Sandbox virtual card {$card->reference} terminated", $card);

        return $card->fresh();
    }

    public function details(VirtualCard $card): array
    {
        if ($card->status === 'terminated') {
            throw ValidationException::withMessages(['card' => 'This card has been terminated.']);
        }

        return [
            'id' => $card->id,
            'reference' => $card->reference,
            'name_on_card' => $card->name_on_card,
            'number' => implode(' ', str_split((string) $card->pan, 4)),
            'cvv' => (string) $card->cvv,
            'expiry' => $card->expiry_month.'/'.substr($card->expiry_year, -2),
            'brand' => $card->brand,
            'brand_label' => $card->brand === 'mastercard' ? 'Mastercard' : 'Visa',
            'status' => $card->status,
            'spend_limit' => $card->spend_limit,
            'currency' => $card->currency,
            'sandbox' => true,
        ];
    }

    public function present(VirtualCard $card): array
    {
        return [
            'id' => $card->id,
            'reference' => $card->reference,
            'name_on_card' => $card->name_on_card,
            'brand' => $card->brand,
            'brand_label' => $card->brand === 'mastercard' ? 'Mastercard' : 'Visa',
            'design' => $card->design,
            'last4' => $card->last4,
            'masked_number' => '•••• •••• •••• '.$card->last4,
            'expiry' => $card->expiry_month.'/'.substr($card->expiry_year, -2),
            'status' => $card->status,
            'spend_limit' => $card->spend_limit,
            'currency' => $card->currency,
            'created_at' => optional($card->created_at)->toIso8601String(),
        ];
    }

    private function generatePan(string $brand): string
    {
        $body = $brand === 'mastercard' ? '5555' : '4242';
        while (strlen($body) < 15) {
            $body .= (string) random_int(0, 9);
        }

        return $body.$this->luhnCheckDigit($body);
    }

    private function luhnCheckDigit(string $number): string
    {
        $sum = 0;
        $double = true;
        for ($index = strlen($number) - 1; $index >= 0; $index--) {
            $digit = (int) $number[$index];
            if ($double) {
                $digit *= 2;
                if ($digit > 9) $digit -= 9;
            }
            $sum += $digit;
            $double = ! $double;
        }

        return (string) ((10 - ($sum % 10)) % 10);
    }
}
