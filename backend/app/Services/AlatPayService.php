<?php

namespace App\Services;

use App\Exceptions\AlatPayException;
use App\Models\AlatPayCollection;
use App\Models\AlatPayWallet;
use App\Models\Customer;
use App\Models\CustomerKycRecord;
use App\Models\SandboxAccount;
use App\Models\SandboxTransaction;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class AlatPayService
{
    public function __construct(
        private readonly AlatPayClient $client,
        private readonly SandboxBankingService $banking,
        private readonly BankLedgerService $ledger,
        private readonly AuditLogger $audit,
    ) {}

    public function enabled(): bool
    {
        return (bool) config('alatpay.enabled') && $this->client->configured();
    }

    public function configured(): bool
    {
        return $this->client->configured();
    }

    public function mock(): bool
    {
        return (bool) config('alatpay.mock') && ! app()->environment('production');
    }

    public function assertEnabled(): void
    {
        if (! $this->enabled()) {
            throw new AlatPayException('Bank funding is not configured yet.');
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function overview(Customer $customer): array
    {
        $wallet = $customer->alatPayWallet()->with(['collections'])->first();
        $kyc = CustomerKycRecord::where('customer_id', $customer->id)->first();

        return [
            'enabled' => $this->enabled(),
            'configured' => $this->configured(),
            'mock' => $this->mock(),
            'bank_name' => (string) config('alatpay.bank_name', 'Wema Bank'),
            'bank_code' => (string) config('alatpay.bank_code', '035'),
            'wallet' => $wallet ? $this->presentWallet($wallet) : null,
            'summary' => [
                'total_collected' => $this->totalCollected($customer),
                'collections' => $customer->alatPayCollections()->count(),
                'last_collection_at' => $customer->alatPayCollections()->max('paid_at'),
            ],
            'setup' => [
                'kyc_status' => $customer->kyc_status,
                'kyc_verified' => $customer->kyc_status === 'verified',
                'bvn_on_file' => filled($kyc?->bvn_fingerprint),
                'bvn_last4' => $kyc?->bvn_last4,
                'can_create' => $this->enabled()
                    && $customer->kyc_status === 'verified'
                    && filled($kyc?->bvn_fingerprint)
                    && ! $wallet?->isActive(),
            ],
        ];
    }

    /**
     * Create a dedicated ALATPay static wallet for the customer. The BVN is
     * verified against the KYC fingerprint, sent to ALATPay, and never stored.
     *
     * @return array<string, mixed>
     */
    public function createWallet(Customer $customer, string $bvn, ?string $email = null): array
    {
        $this->assertEnabled();
        $this->assertBvn($customer, $bvn);

        $existing = $customer->alatPayWallet()->first();
        if ($existing?->isActive()) {
            throw ValidationException::withMessages([
                'wallet' => 'Your dedicated account is already active.',
            ]);
        }
        if ($existing?->isPendingOtp()) {
            throw ValidationException::withMessages([
                'otp' => 'An OTP was already sent. Enter the OTP to finish setting up your account.',
            ]);
        }

        $response = $this->client->createStaticWallet($bvn, $email ?? $customer->email);
        $staticWalletId = (string) ($response['id'] ?? $response['staticWalletId'] ?? '');
        $trackingId = (string) ($response['otpTrackingID'] ?? $response['trackingId'] ?? '');
        if ($staticWalletId === '' || $trackingId === '') {
            throw new AlatPayException('ALATPay did not return a wallet setup reference.');
        }

        $wallet = AlatPayWallet::updateOrCreate(
            ['customer_id' => $customer->id],
            [
                'business_id' => (string) config('alatpay.business_id'),
                'static_wallet_id' => $staticWalletId,
                'otp_tracking_id' => $trackingId,
                'account_number' => $response['accountNumber'] ?? null,
                'account_name' => $response['accountName'] ?? null,
                'bank_name' => (string) config('alatpay.bank_name', 'Wema Bank'),
                'bank_code' => (string) config('alatpay.bank_code', '035'),
                'wallet_type' => (int) config('alatpay.static_wallet_type', 1),
                'status' => filled($response['accountNumber'] ?? null) ? 'active' : 'otp_pending',
                'last_error' => null,
                'metadata' => [
                    'provider_message' => $response['message'] ?? null,
                    'phone_number' => $response['phoneNumber'] ?? null,
                    'created_at' => now()->toIso8601String(),
                ],
            ],
        );

        $this->audit->record('alatpay.wallet.created', 'ALATPay static wallet requested', $wallet);

        return [
            'wallet' => $this->presentWallet($wallet->fresh()),
            'message' => $response['message'] ?? 'An OTP has been sent to the phone number linked to your BVN.',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function verifyWallet(AlatPayWallet $wallet, string $otp): array
    {
        $this->assertEnabled();
        if ($wallet->isActive()) {
            return ['wallet' => $this->presentWallet($wallet), 'message' => 'Your account is already active.'];
        }
        if (! $wallet->isPendingOtp() || ! $wallet->static_wallet_id || ! $wallet->otp_tracking_id) {
            throw ValidationException::withMessages(['otp' => 'Start the account setup again to receive a new OTP.']);
        }

        $response = $this->client->validateStaticWallet($wallet->static_wallet_id, $otp, $wallet->otp_tracking_id);
        $accountNumber = (string) ($response['accountNumber'] ?? $response['data']['accountNumber'] ?? '');
        if ($accountNumber === '') {
            throw new AlatPayException('ALATPay did not return an account number. Please contact support.');
        }

        $wallet->forceFill([
            'account_number' => $accountNumber,
            'account_name' => $response['accountName'] ?? $response['data']['accountName'] ?? $wallet->customer->full_name,
            'status' => 'active',
            'last_error' => null,
            'metadata' => array_merge($wallet->metadata ?? [], [
                'verified_at' => now()->toIso8601String(),
                'provider_wallet_id' => $response['id'] ?? null,
            ]),
        ])->save();

        $this->audit->record('alatpay.wallet.activated', 'ALATPay static wallet activated', $wallet);

        return [
            'wallet' => $this->presentWallet($wallet->fresh()),
            'message' => 'Your dedicated account is ready.',
        ];
    }

    /**
     * @return array{collections:int,credited:int,amount:string}
     */
    public function syncWallet(AlatPayWallet $wallet, int $maxPages = 5): array
    {
        $this->assertEnabled();
        if (! $wallet->isActive()) {
            throw ValidationException::withMessages(['wallet' => 'This account is not active yet.']);
        }

        $collections = 0;
        $credited = 0;
        $amount = '0.00';
        $page = 1;

        try {
            do {
                $response = $this->client->collectionHistory($wallet->static_wallet_id, $page, 50);
                $rows = $response['staticAccountTransactionResponses']
                    ?? $response['data']
                    ?? $response['staticAccountTransactions']
                    ?? [];

                if (! is_array($rows)) {
                    break;
                }

                foreach ($rows as $row) {
                    if (! is_array($row) || ! $this->isSuccessful($row['status'] ?? null)) {
                        continue;
                    }
                    $result = $this->creditCollection($wallet, $row);
                    if ($result !== null) {
                        $collections++;
                        if ($result['credited']) {
                            $credited++;
                            $amount = bcadd($amount, $result['amount'], 2);
                        }
                    }
                }

                $paging = $response['pagingData'] ?? [];
                $hasNext = (bool) ($paging['hasNext'] ?? false);
                $totalPages = (int) ($paging['totalPages'] ?? 0);
                $page++;
            } while ($hasNext && $page <= $maxPages);

            $wallet->forceFill(['last_synced_at' => now(), 'last_error' => null])->save();
        } catch (Throwable $error) {
            $wallet->forceFill(['last_error' => Str::limit($error->getMessage(), 500)])->save();
            throw $error;
        }

        return ['collections' => $collections, 'credited' => $credited, 'amount' => $amount];
    }

    /**
     * @return array{wallet:int,credited:int,amount:string,failed:int}
     */
    public function syncAll(): array
    {
        $this->assertEnabled();

        $wallets = AlatPayWallet::where('status', 'active')->get();
        $credited = 0;
        $amount = '0.00';
        $failed = 0;

        foreach ($wallets as $wallet) {
            try {
                $result = $this->syncWallet($wallet);
                $credited += $result['credited'];
                $amount = bcadd($amount, $result['amount'], 2);
            } catch (Throwable $error) {
                $failed++;
                $wallet->forceFill(['last_error' => Str::limit($error->getMessage(), 500)])->save();
            }
        }

        return ['wallet' => $wallets->count(), 'credited' => $credited, 'amount' => $amount, 'failed' => $failed];
    }

    /**
     * @return array{credited:bool,amount:string}|null
     */
    private function creditCollection(AlatPayWallet $wallet, array $row): ?array
    {
        $providerId = (string) ($row['staticAccountTransactionId'] ?? $row['id'] ?? $row['transactionId'] ?? '');
        if ($providerId === '') {
            return null;
        }

        $amount = bcadd((string) ($row['amount'] ?? '0'), '0', 2);
        if (bccomp($amount, '0', 2) !== 1) {
            return null;
        }

        $paidAt = $this->date($row['transactionDate'] ?? $row['paidAt'] ?? null);
        $narration = Str::limit((string) ($row['narration'] ?? 'ALATPay bank transfer'), 200);

        $collection = AlatPayCollection::firstOrCreate(
            ['provider_transaction_id' => $providerId],
            [
                'alatpay_wallet_id' => $wallet->id,
                'customer_id' => $wallet->customer_id,
                'amount' => $amount,
                'narration' => $narration,
                'channel' => $row['channel'] ?? 'Bank Transfer',
                'status' => 'pending',
                'paid_at' => $paidAt,
                'raw' => $this->sanitiseRow($row),
            ],
        );

        if ($collection->credited_at) {
            return ['credited' => false, 'amount' => '0.00'];
        }

        return DB::transaction(function () use ($collection, $wallet, $amount, $narration) {
            $collection = AlatPayCollection::whereKey($collection->id)->lockForUpdate()->firstOrFail();
            if ($collection->credited_at) {
                return ['credited' => false, 'amount' => '0.00'];
            }

            $customer = $wallet->customer()->firstOrFail();
            $this->banking->accountFor($customer);
            $account = SandboxAccount::where('customer_id', $customer->id)->lockForUpdate()->firstOrFail();

            $balance = bcadd((string) $account->available_balance, $amount, 2);
            $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

            $key = 'alatpay:collection:'.$collection->provider_transaction_id;
            $journal = $this->ledger->post(
                'alatpay_collection',
                'ALATPay collection · '.$collection->provider_transaction_id,
                $key.':journal',
                [
                    ['code' => '1000', 'debit' => $amount, 'memo' => 'ALATPay/Wema collection'],
                    ['code' => '2000', 'credit' => $amount, 'memo' => 'Customer wallet liability'],
                ],
                ['collection_id' => $collection->id, 'customer_id' => $customer->id],
            );

            $transaction = $this->recordWallet($account, [
                'type' => 'deposit',
                'direction' => 'credit',
                'amount' => $amount,
                'balance_after' => $balance,
                'bank_journal_entry_id' => $journal->id,
                'narration' => 'Bank transfer · '.$narration,
                'metadata' => [
                    'provider' => 'alatpay',
                    'collection_id' => $collection->id,
                    'provider_transaction_id' => $collection->provider_transaction_id,
                    'account_number' => $wallet->account_number,
                ],
            ], $key.':wallet');

            $collection->forceFill([
                'status' => 'credited',
                'sandbox_transaction_id' => $transaction->id,
                'bank_journal_entry_id' => $journal->id,
                'credited_at' => now(),
            ])->save();

            $this->audit->record('alatpay.collection.credited', "ALATPay collection of ₦{$amount} credited", $collection);

            return ['credited' => true, 'amount' => $amount];
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function presentWallet(AlatPayWallet $wallet): array
    {
        $wallet->loadMissing('collections');

        return [
            'id' => $wallet->id,
            'status' => $wallet->status,
            'account_number' => $wallet->account_number,
            'account_name' => $wallet->account_name,
            'bank_name' => $wallet->bank_name,
            'bank_code' => $wallet->bank_code,
            'wallet_type' => $wallet->wallet_type,
            'last_synced_at' => $wallet->last_synced_at?->toIso8601String(),
            'last_error' => $wallet->last_error,
            'total_collected' => bcadd((string) $wallet->collections()->whereNotNull('credited_at')->sum('amount'), '0', 2),
            'collections' => $wallet->collections->take(10)->map(fn (AlatPayCollection $collection) => $this->presentCollection($collection))->values()->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function presentCollection(AlatPayCollection $collection): array
    {
        return [
            'id' => $collection->id,
            'amount' => (string) $collection->amount,
            'narration' => $collection->narration,
            'channel' => $collection->channel,
            'status' => $collection->status,
            'paid_at' => $collection->paid_at?->toIso8601String(),
            'credited_at' => $collection->credited_at?->toIso8601String(),
            'reference' => $collection->transaction?->reference,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function presentForAdmin(AlatPayWallet $wallet): array
    {
        return $this->presentWallet($wallet) + [
            'customer' => $wallet->customer ? [
                'id' => $wallet->customer->id,
                'reference' => $wallet->customer->reference,
                'full_name' => $wallet->customer->full_name,
                'phone' => $wallet->customer->phone,
                'email' => $wallet->customer->email,
            ] : null,
        ];
    }

    private function assertBvn(Customer $customer, string $bvn): void
    {
        if (! preg_match('/^\d{11}$/', $bvn)) {
            throw ValidationException::withMessages(['bvn' => 'Enter a valid 11-digit BVN.']);
        }
        if ($customer->kyc_status !== 'verified') {
            throw ValidationException::withMessages(['bvn' => 'Complete KYC verification before creating your dedicated account.']);
        }

        $kyc = CustomerKycRecord::where('customer_id', $customer->id)->first();
        if (! $kyc?->bvn_fingerprint) {
            throw ValidationException::withMessages(['bvn' => 'Add your BVN to your KYC profile before creating your dedicated account.']);
        }

        $fingerprint = hash_hmac('sha256', $bvn, (string) config('app.key'));
        if (! hash_equals((string) $kyc->bvn_fingerprint, $fingerprint)) {
            throw ValidationException::withMessages(['bvn' => 'This BVN does not match the BVN on your verified KYC profile.']);
        }
    }

    private function totalCollected(Customer $customer): string
    {
        return bcadd((string) $customer->alatPayCollections()->whereNotNull('credited_at')->sum('amount'), '0', 2);
    }

    private function isSuccessful(mixed $status): bool
    {
        if (is_bool($status)) {
            return $status;
        }
        if (is_numeric($status)) {
            return (int) $status === 1;
        }

        return in_array(strtolower((string) $status), ['success', 'successful', 'completed', 'credited', 'true'], true);
    }

    private function date(mixed $value): CarbonImmutable
    {
        try {
            return $value ? CarbonImmutable::parse((string) $value) : CarbonImmutable::now();
        } catch (Throwable) {
            return CarbonImmutable::now();
        }
    }

    private function sanitiseRow(array $row): array
    {
        unset($row['bvn'], $row['accountNumber'], $row['phoneNumber']);

        return $row;
    }

    private function recordWallet(SandboxAccount $account, array $data, string $idempotencyKey): SandboxTransaction
    {
        try {
            return SandboxTransaction::create([
                'account_id' => $account->id,
                'bank_journal_entry_id' => $data['bank_journal_entry_id'] ?? null,
                'reference' => 'SBT-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'idempotency_key' => $idempotencyKey,
                'type' => $data['type'],
                'direction' => $data['direction'],
                'amount' => $data['amount'],
                'fee' => '0.00',
                'balance_after' => $data['balance_after'],
                'status' => 'completed',
                'narration' => $data['narration'] ?? null,
                'metadata' => $data['metadata'] ?? null,
            ]);
        } catch (Throwable $error) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return $existing;
            }
            throw $error;
        }
    }
}
