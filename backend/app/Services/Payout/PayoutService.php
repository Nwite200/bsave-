<?php

namespace App\Services\Payout;

use App\Models\Customer;
use App\Models\PayoutEvent;
use App\Models\PayoutRequest;
use App\Models\SandboxAccount;
use App\Models\SandboxTransaction;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\BankLedgerService;
use App\Services\SandboxBankingService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class PayoutService
{
    public function __construct(
        private readonly PayoutProvider $provider,
        private readonly SandboxBankingService $banking,
        private readonly BankLedgerService $ledger,
        private readonly AuditLogger $audit,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function config(): array
    {
        return [
            'enabled' => $this->provider->enabled(),
            'provider' => $this->provider->name(),
            'environment' => (string) config('wema_payout.environment', 'sandbox'),
            'verified' => (bool) config('wema_payout.verified'),
            'mock' => (bool) config('wema_payout.mock') && ! app()->environment('production'),
            'currency' => (string) config('wema_payout.currency', 'NGN'),
            'min_amount' => (string) config('wema_payout.min_amount', '100.00'),
            'max_amount' => (string) config('wema_payout.max_amount', '1000000.00'),
            'fee' => (string) config('wema_payout.fee', '0.00'),
        ];
    }

    /**
     * @return array<int, array{code:string,name:string}>
     */
    public function banks(): array
    {
        if (! $this->provider->enabled()) {
            return [];
        }

        return $this->provider->banks();
    }

    /**
     * @return array{bank_code:string,bank_name:string,account_number:string,account_name:string}
     */
    public function nameEnquiry(string $bankCode, string $accountNumber): array
    {
        $this->assertEnabled();
        if (! preg_match('/^\d{10}$/', $accountNumber)) {
            throw ValidationException::withMessages(['account_number' => 'Enter a valid 10-digit NUBAN account number.']);
        }

        try {
            $result = $this->provider->nameEnquiry($bankCode, $accountNumber);
        } catch (PayoutProviderException $error) {
            throw ValidationException::withMessages(['account_number' => $error->getMessage()]);
        }

        if (($result['bank_name'] ?? '') === '') {
            $result['bank_name'] = collect($this->banks())->firstWhere('code', $bankCode)['name'] ?? 'Bank';
        }

        return $result;
    }

    /**
     * Reserve the customer's funds, then submit the payout. The bank response
     * decides whether the reservation is settled, released or left pending.
     */
    /**
     * @return array{payout:PayoutRequest,created:bool}
     */
    public function create(Customer $customer, User $user, array $data): array
    {
        $this->assertEnabled();

        $amount = $this->positive((string) $data['amount'], 'amount');
        $fee = bcadd((string) config('wema_payout.fee', '0.00'), '0', 2);
        $total = bcadd($amount, $fee, 2);
        $min = (string) config('wema_payout.min_amount', '100.00');
        $max = (string) config('wema_payout.max_amount', '1000000.00');
        if (bccomp($amount, $min, 2) === -1) {
            throw ValidationException::withMessages(['amount' => 'The minimum withdrawal is ₦'.number_format((float) $min, 2).'.']);
        }
        if (bccomp($amount, $max, 2) === 1) {
            throw ValidationException::withMessages(['amount' => 'The maximum withdrawal is ₦'.number_format((float) $max, 2).'.']);
        }

        [$payout, $created] = DB::transaction(function () use ($customer, $user, $data, $amount, $fee, $total) {
            $existing = PayoutRequest::where('idempotency_key', $data['idempotency_key'])->first();
            if ($existing) {
                return [$existing, false];
            }

            $this->banking->accountFor($customer);
            $account = SandboxAccount::where('customer_id', $customer->id)->lockForUpdate()->firstOrFail();
            if (bccomp((string) $account->available_balance, $total, 2) === -1) {
                throw ValidationException::withMessages(['amount' => 'Insufficient available balance for this withdrawal.']);
            }

            $payout = PayoutRequest::create([
                'reference' => PayoutRequest::nextReference(),
                'idempotency_key' => (string) $data['idempotency_key'],
                'customer_id' => $customer->id,
                'user_id' => $user->id,
                'sandbox_account_id' => $account->id,
                'type' => $data['type'] ?? 'withdrawal',
                'bank_code' => (string) $data['bank_code'],
                'bank_name' => (string) $data['bank_name'],
                'account_number' => (string) $data['account_number'],
                'account_name' => (string) $data['account_name'],
                'amount' => $amount,
                'fee' => $fee,
                'narration' => $data['narration'] ?? null,
                'status' => 'pending',
                'provider' => $this->provider->name(),
                'request_payload' => PayoutRedactor::redact([
                    'bank_code' => $data['bank_code'],
                    'account_number' => $data['account_number'],
                    'amount' => $amount,
                    'fee' => $fee,
                ]),
                'reserved_at' => now(),
            ]);

            $balance = bcsub((string) $account->available_balance, $total, 2);
            $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

            $key = 'payout:'.$payout->reference;
            $lines = [
                ['code' => '2000', 'debit' => $total, 'memo' => 'Customer wallet'],
                ['code' => '2050', 'credit' => $amount, 'memo' => 'Payout clearing'],
            ];
            if (bccomp($fee, '0', 2) === 1) {
                $lines[] = ['code' => '3000', 'credit' => $fee, 'memo' => 'Withdrawal fee'];
            }
            $journal = $this->ledger->post('payout_reserved', 'Withdrawal reserved · '.$payout->reference, $key.':reserve', $lines, [
                'payout_id' => $payout->id,
                'customer_id' => $customer->id,
            ]);

            $transaction = $this->recordWallet($account, [
                'type' => 'withdrawal',
                'direction' => 'debit',
                'amount' => $total,
                'status' => 'pending',
                'balance_after' => $balance,
                'bank_journal_entry_id' => $journal->id,
                'narration' => 'Withdrawal to '.$payout->bank_name.' · '.$payout->account_number,
                'metadata' => ['payout_id' => $payout->id, 'payout_reference' => $payout->reference, 'fee' => $fee],
            ], $key.':wallet');

            $payout->forceFill([
                'wallet_transaction_id' => $transaction->id,
                'journal_entry_id' => $journal->id,
            ])->save();

            $this->event($payout, 'created', null, 'pending', 'Withdrawal reserved and queued for the bank.', [], $user->id);

            return [$payout, true];
        });

        return ['payout' => $created ? $this->submit($payout) : $payout, 'created' => $created];
    }

    public function submit(PayoutRequest $payout): PayoutRequest
    {
        $payout->refresh();
        if ($payout->status !== 'pending') {
            return $payout;
        }

        $payout->forceFill([
            'status' => 'processing',
            'attempts' => $payout->attempts + 1,
            'submitted_at' => now(),
        ])->save();
        $this->event($payout, 'submitted', 'pending', 'processing', 'Submitted to the payout provider.');

        try {
            $result = $this->provider->transfer($payout);
        } catch (PayoutProviderException $error) {
            return $error->unknown
                ? $this->markUnknown($payout, $error->getMessage(), $error->providerCode, $error->response)
                : $this->markFailed($payout, $error->getMessage(), $error->providerCode, $error->response);
        } catch (Throwable $error) {
            // A timeout or transport failure is never treated as a failed payout.
            return $this->markUnknown($payout, 'The bank response was not received. The transaction is being reconciled.', 'TRANSPORT', []);
        }

        return $this->applyResult($payout, $result);
    }

    public function reconcile(PayoutRequest $payout): PayoutRequest
    {
        $payout->refresh();
        if ($payout->isFinal()) {
            return $payout;
        }

        try {
            $result = $this->provider->status($payout);
        } catch (PayoutProviderException $error) {
            return $this->markUnknown($payout, $error->getMessage(), $error->providerCode, $error->response);
        } catch (Throwable) {
            return $this->markUnknown($payout, 'The status check did not complete. No funds were released.', 'RECONCILE_TRANSPORT', []);
        }

        return $this->applyResult($payout, $result);
    }

    public function applyResult(PayoutRequest $payout, PayoutResult $result): PayoutRequest
    {
        return match ($result->status) {
            'successful' => $this->markSuccessful($payout, $result),
            'failed' => $this->markFailed($payout, $result->message ?? 'The bank declined the transfer.', $result->code, $result->raw, $result->providerReference),
            'reversed' => $this->markReversed($payout, $result->message ?? 'The bank reversed the transfer.', $result->code, $result->raw),
            'processing' => $this->markUnknown($payout, $result->message ?? 'The bank is still processing the transfer.', $result->code, $result->raw, $result->providerReference),
            default => $this->markUnknown($payout, $result->message ?? 'The bank returned an uncertain status.', $result->code, $result->raw, $result->providerReference),
        };
    }

    public function markSuccessful(PayoutRequest $payout, PayoutResult $result): PayoutRequest
    {
        return DB::transaction(function () use ($payout, $result) {
            $payout = PayoutRequest::whereKey($payout->id)->lockForUpdate()->firstOrFail();
            if ($payout->status === 'successful') {
                return $payout;
            }
            if (in_array($payout->status, ['failed', 'reversed'], true)) {
                return $payout;
            }

            $key = 'payout:'.$payout->reference;
            $this->ledger->post('payout_settled', 'Withdrawal settled · '.$payout->reference, $key.':settle', [
                ['code' => '2050', 'debit' => (string) $payout->amount, 'memo' => 'Payout clearing'],
                ['code' => '1000', 'credit' => (string) $payout->amount, 'memo' => 'Cash at bank'],
            ], ['payout_id' => $payout->id]);

            $payout->walletTransaction?->forceFill(['status' => 'completed'])->save();

            $payout->forceFill([
                'status' => 'successful',
                'provider_reference' => $result->providerReference ?: $payout->provider_reference,
                'provider_status' => $result->providerStatus,
                'provider_message' => Str::limit((string) $result->message, 1000),
                'response_payload' => PayoutRedactor::redact($result->raw),
                'completed_at' => now(),
            ])->save();

            $this->event($payout, 'successful', 'processing', 'successful', $result->message ?? 'Transfer successful.', $result->raw);
            $this->audit->record('payout.successful', 'Payout '.$payout->reference.' settled', $payout);

            return $payout;
        });
    }

    public function markFailed(PayoutRequest $payout, string $message, ?string $code = null, array $raw = [], ?string $providerReference = null): PayoutRequest
    {
        return DB::transaction(function () use ($payout, $message, $code, $raw, $providerReference) {
            $payout = PayoutRequest::whereKey($payout->id)->lockForUpdate()->firstOrFail();
            if (in_array($payout->status, ['failed', 'reversed', 'successful'], true)) {
                return $payout;
            }

            $key = 'payout:'.$payout->reference;
            $lines = [
                ['code' => '2050', 'debit' => (string) $payout->amount, 'memo' => 'Payout clearing released'],
                ['code' => '2000', 'credit' => (string) $payout->amount, 'memo' => 'Customer wallet refund'],
            ];
            if (bccomp((string) $payout->fee, '0', 2) === 1) {
                $lines[] = ['code' => '3000', 'debit' => (string) $payout->fee, 'memo' => 'Withdrawal fee reversed'];
                $lines[] = ['code' => '2000', 'credit' => (string) $payout->fee, 'memo' => 'Customer wallet fee refund'];
            }
            $journal = $this->ledger->post('payout_released', 'Withdrawal released · '.$payout->reference, $key.':release', $lines, [
                'payout_id' => $payout->id,
            ]);

            $account = SandboxAccount::whereKey($payout->sandbox_account_id)->lockForUpdate()->firstOrFail();
            $refund = bcadd((string) $payout->amount, (string) $payout->fee, 2);
            $balance = bcadd((string) $account->available_balance, $refund, 2);
            $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

            $reversal = $this->recordWallet($account, [
                'type' => 'payout_reversal',
                'direction' => 'credit',
                'amount' => $refund,
                'status' => 'completed',
                'balance_after' => $balance,
                'bank_journal_entry_id' => $journal->id,
                'narration' => 'Withdrawal failed — funds returned',
                'metadata' => ['payout_id' => $payout->id, 'payout_reference' => $payout->reference],
            ], $key.':refund:wallet');

            $payout->walletTransaction?->forceFill(['status' => 'reversed'])->save();

            $payout->forceFill([
                'status' => 'failed',
                'provider_reference' => $providerReference ?: $payout->provider_reference,
                'provider_status' => $code,
                'provider_message' => Str::limit($message, 1000),
                'response_payload' => PayoutRedactor::redact($raw),
                'completed_at' => now(),
                'reversal_transaction_id' => $reversal->id,
                'reversal_journal_entry_id' => $journal->id,
            ])->save();

            $this->event($payout, 'failed', 'processing', 'failed', $message, $raw);
            $this->audit->record('payout.failed', 'Payout '.$payout->reference.' failed and funds released', $payout);

            return $payout;
        });
    }

    public function markUnknown(PayoutRequest $payout, string $message, ?string $code = null, array $raw = [], ?string $providerReference = null): PayoutRequest
    {
        return DB::transaction(function () use ($payout, $message, $code, $raw, $providerReference) {
        $payout = PayoutRequest::whereKey($payout->id)->lockForUpdate()->firstOrFail();
        if ($payout->isFinal()) {
            return $payout;
        }

        $payout->forceFill([
            'status' => 'unknown',
            'provider_reference' => $providerReference ?: $payout->provider_reference,
            'provider_status' => $code,
            'provider_message' => Str::limit($message, 1000),
            'response_payload' => PayoutRedactor::redact($raw),
        ])->save();

        $this->event($payout, 'unknown', 'processing', 'unknown', $message, $raw);

        return $payout;
        });
    }

    public function markReversed(PayoutRequest $payout, string $message, ?string $code = null, array $raw = []): PayoutRequest
    {
        return DB::transaction(function () use ($payout, $message, $code, $raw) {
            $payout = PayoutRequest::whereKey($payout->id)->lockForUpdate()->firstOrFail();
            if ($payout->status === 'reversed') {
                return $payout;
            }
            if ($payout->status !== 'successful') {
                return $payout;
            }

            $key = 'payout:'.$payout->reference;
            $journal = $this->ledger->post('payout_reversed', 'Withdrawal reversed · '.$payout->reference, $key.':reverse', [
                ['code' => '1000', 'debit' => (string) $payout->amount, 'memo' => 'Cash at bank reversed'],
                ['code' => '2000', 'credit' => (string) $payout->amount, 'memo' => 'Customer wallet refund'],
            ], ['payout_id' => $payout->id]);

            $account = SandboxAccount::whereKey($payout->sandbox_account_id)->lockForUpdate()->firstOrFail();
            $balance = bcadd((string) $account->available_balance, (string) $payout->amount, 2);
            $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

            $reversal = $this->recordWallet($account, [
                'type' => 'payout_reversal',
                'direction' => 'credit',
                'amount' => (string) $payout->amount,
                'status' => 'completed',
                'balance_after' => $balance,
                'bank_journal_entry_id' => $journal->id,
                'narration' => 'Bank reversal — funds returned',
                'metadata' => ['payout_id' => $payout->id, 'payout_reference' => $payout->reference],
            ], $key.':reverse:wallet');

            $payout->forceFill([
                'status' => 'reversed',
                'provider_status' => $code,
                'provider_message' => Str::limit($message, 1000),
                'response_payload' => PayoutRedactor::redact($raw),
                'reversed_at' => now(),
                'reversal_transaction_id' => $reversal->id,
                'reversal_journal_entry_id' => $journal->id,
            ])->save();

            $this->event($payout, 'reversed', 'successful', 'reversed', $message, $raw);
            $this->audit->record('payout.reversed', 'Payout '.$payout->reference.' reversed', $payout);

            return $payout;
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function present(PayoutRequest $payout, bool $admin = false): array
    {
        $payout->loadMissing(['customer', 'events']);

        $data = [
            'id' => $payout->id,
            'reference' => $payout->reference,
            'type' => $payout->type,
            'status' => $payout->status,
            'amount' => (string) $payout->amount,
            'fee' => (string) $payout->fee,
            'bank_code' => $payout->bank_code,
            'bank_name' => $payout->bank_name,
            'account_number' => $payout->account_number,
            'account_name' => $payout->account_name,
            'narration' => $payout->narration,
            'provider' => $payout->provider,
            'provider_reference' => $payout->provider_reference,
            'provider_status' => $payout->provider_status,
            'provider_message' => $payout->provider_message,
            'attempts' => $payout->attempts,
            'created_at' => $payout->created_at?->toIso8601String(),
            'submitted_at' => $payout->submitted_at?->toIso8601String(),
            'completed_at' => $payout->completed_at?->toIso8601String(),
            'reversed_at' => $payout->reversed_at?->toIso8601String(),
            'can_reconcile' => in_array($payout->status, ['pending', 'processing', 'unknown'], true),
            'events' => $payout->events->map(fn (PayoutEvent $event) => [
                'event' => $event->event,
                'from_status' => $event->from_status,
                'to_status' => $event->to_status,
                'message' => $event->message,
                'created_at' => $event->created_at?->toIso8601String(),
            ])->values()->all(),
        ];

        if ($admin) {
            $data['customer'] = $payout->customer ? [
                'id' => $payout->customer->id,
                'reference' => $payout->customer->reference,
                'full_name' => $payout->customer->full_name,
                'phone' => $payout->customer->phone,
                'email' => $payout->customer->email,
            ] : null;
            $data['request_payload'] = PayoutRedactor::redact($payout->request_payload ?? []);
            $data['response_payload'] = PayoutRedactor::redact($payout->response_payload ?? []);
        }

        return $data;
    }

    private function assertEnabled(): void
    {
        if (! $this->provider->enabled()) {
            throw new PayoutProviderException(
                'Wema payouts are not enabled. Confirm the official payout specification and credentials before enabling live payouts.',
                false,
                'PAYOUT_NOT_ENABLED',
            );
        }
    }

    private function positive(string $value, string $field): string
    {
        if (! is_numeric($value)) {
            throw ValidationException::withMessages([$field => 'Enter a valid amount.']);
        }
        $amount = bcadd($value, '0', 2);
        if (bccomp($amount, '0', 2) !== 1) {
            throw ValidationException::withMessages([$field => 'Amount must be greater than zero.']);
        }

        return $amount;
    }

    private function event(PayoutRequest $payout, string $event, ?string $from, ?string $to, ?string $message = null, array $payload = [], ?int $actorId = null): void
    {
        PayoutEvent::create([
            'payout_request_id' => $payout->id,
            'event' => $event,
            'from_status' => $from,
            'to_status' => $to,
            'message' => Str::limit((string) $message, 1000),
            'payload' => PayoutRedactor::redact($payload),
            'actor_id' => $actorId ?? auth()->id(),
        ]);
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
                'status' => $data['status'] ?? 'completed',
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
