<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\DailySavingsAccount;
use App\Models\DailySavingsTransaction;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DailySavingsService
{
    public function __construct(
        private readonly BankLedgerService $ledger,
        private readonly NotificationService $notifications,
    ) {}

    public function accountFor(Customer $customer): DailySavingsAccount
    {
        return DailySavingsAccount::firstOrCreate(
            ['customer_id' => $customer->id],
            [
                'account_number' => 'DSA'.str_pad((string) $customer->id, 8, '0', STR_PAD_LEFT),
                'balance' => '0.00',
                'daily_target' => '1000.00',
                'status' => 'active',
            ],
        );
    }

    public function credit(Customer $customer, string $amount, User $agent, string $idempotencyKey, ?string $note = null): array
    {
        if (! is_numeric($amount)) {
            throw ValidationException::withMessages(['amount' => 'Enter a valid amount.']);
        }
        $amount = bcadd($amount, '0', 2);
        if (bccomp($amount, '0', 2) !== 1) {
            throw ValidationException::withMessages(['amount' => 'Amount must be greater than zero.']);
        }
        if (bccomp($amount, '500000', 2) === 1) {
            throw ValidationException::withMessages(['amount' => 'Daily savings credit cannot exceed ₦500,000.']);
        }

        return DB::transaction(function () use ($customer, $amount, $agent, $idempotencyKey, $note) {
            $existing = DailySavingsTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = $this->accountFor($customer);
            $account = DailySavingsAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();
            $next = bcadd((string) $account->balance, $amount, 2);
            $account->update(['balance' => $next]);

            $this->ledger->post(
                'daily_savings_credit',
                $note ?? "Daily savings credit for {$customer->reference}",
                $idempotencyKey.':journal',
                [
                    ['code' => '1000', 'debit' => $amount, 'memo' => 'Field cash collection'],
                    ['code' => '2010', 'credit' => $amount, 'memo' => 'Customer daily savings'],
                ],
                ['daily_savings_account_id' => $account->id, 'agent_id' => $agent->id],
            );

            $transaction = DailySavingsTransaction::create([
                'account_id' => $account->id,
                'customer_id' => $customer->id,
                'agent_id' => $agent->id,
                'reference' => 'DSV-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'idempotency_key' => $idempotencyKey,
                'amount' => $amount,
                'type' => 'credit',
                'balance_after' => $next,
                'narration' => $note ?? "Daily savings collected by {$agent->name}",
                'status' => 'completed',
            ]);

            $this->notifications->inApp(
                $customer,
                'Daily savings credited',
                "{$agent->name} credited ₦".number_format((float) $amount, 2)." to your daily savings account.",
                'daily_savings',
                ['reference' => $transaction->reference],
            );

            $managers = User::whereHas('role', fn ($query) => $query->whereIn('slug', ['super_admin', 'compliance_officer', 'credit_officer']))->get();
            foreach ($managers as $manager) {
                $this->notifications->inApp(
                    $manager,
                    'Field daily savings credit',
                    "{$agent->name} credited ₦".number_format((float) $amount, 2)." to {$customer->full_name} ({$customer->reference}).",
                    'daily_savings',
                    ['reference' => $transaction->reference, 'customer' => $customer->reference],
                );
            }

            AuditLogger::record('daily_savings.credit', "Daily savings credit {$transaction->reference} of {$amount}", $transaction);

            return ['transaction' => $transaction->fresh(['agent']), 'account' => $account->fresh(), 'was_existing' => false];
        });
    }

    public function summary(Customer $customer): array
    {
        $account = $this->accountFor($customer);
        $today = (string) $account->transactions()->whereDate('created_at', today())->sum('amount');

        return [
            'account' => $this->presentAccount($account),
            'today_total' => bcadd($today, '0', 2),
            'history' => $account->transactions()->limit(30)->get()->map(fn (DailySavingsTransaction $tx) => $this->presentTransaction($tx))->all(),
        ];
    }

    public function presentAccount(DailySavingsAccount $account): array
    {
        return [
            'id' => $account->id,
            'account_number' => $account->account_number,
            'account_name' => $account->customer?->full_name,
            'balance' => $account->balance,
            'daily_target' => $account->daily_target,
            'status' => $account->status,
        ];
    }

    public function presentTransaction(DailySavingsTransaction $tx): array
    {
        return [
            'id' => $tx->id,
            'reference' => $tx->reference,
            'amount' => $tx->amount,
            'balance_after' => $tx->balance_after,
            'narration' => $tx->narration,
            'agent' => $tx->agent?->name,
            'created_at' => optional($tx->created_at)->toIso8601String(),
        ];
    }

    public function recentCredits(int $limit = 50): array
    {
        return DailySavingsTransaction::with(['agent', 'customer'])->latest()->limit($limit)->get()
            ->map(fn (DailySavingsTransaction $tx) => $this->presentTransaction($tx) + ['customer' => $tx->customer?->full_name, 'customer_reference' => $tx->customer?->reference])->all();
    }
}
