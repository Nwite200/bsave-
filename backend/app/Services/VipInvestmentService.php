<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\SandboxAccount;
use App\Models\SandboxTransaction;
use App\Models\VipInvestment;
use App\Models\VipInvestmentPayout;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class VipInvestmentService
{
    public function __construct(
        private readonly BankLedgerService $ledger,
        private readonly SandboxBankingService $banking,
        private readonly AuditLogger $audit,
    ) {}

    public function enabled(): bool
    {
        return config('banking.mode') === 'sandbox'
            && ! app()->environment('production')
            && (bool) config('banking.vip_investment.enabled', true);
    }

    public function assertEnabled(): void
    {
        if (! $this->enabled()) {
            abort(423, 'VIP Investment is not enabled in this environment.');
        }
    }

    public function terms(): array
    {
        return [
            'label' => (string) config('banking.vip_investment.label', 'VIP Investment'),
            'currency' => (string) config('banking.sandbox.currency', 'NGN'),
            'monthly_rate' => (float) config('banking.vip_investment.monthly_rate', 0.025),
            'monthly_rate_percent' => (float) config('banking.vip_investment.monthly_rate', 0.025) * 100,
            'tenor_months' => (int) config('banking.vip_investment.tenor_months', 12),
            'min_amount' => (string) config('banking.vip_investment.min_amount', '50000.00'),
            'max_amount' => (string) config('banking.vip_investment.max_amount', '5000000.00'),
            'requires_verified_kyc' => (bool) config('banking.vip_investment.requires_verified_kyc', true),
            'enabled' => $this->enabled(),
        ];
    }

    public function summary(Customer $customer): array
    {
        $plans = $customer->vipInvestments();
        $active = (clone $plans)->where('status', 'active');

        return [
            'active_plans' => (clone $active)->count(),
            'active_principal' => bcadd((string) (clone $active)->sum('principal'), '0', 2),
            'monthly_income' => bcadd((string) (clone $active)->sum('monthly_payout'), '0', 2),
            'total_earned' => bcadd((string) $customer->vipInvestmentPayouts()->where('kind', 'monthly')->sum('amount'), '0', 2),
            'completed_plans' => (clone $plans)->where('status', 'completed')->count(),
            'next_payout_at' => (clone $active)->whereNotNull('next_payout_at')->min('next_payout_at'),
        ];
    }

    public function invest(Customer $customer, string $amount, string $idempotencyKey): array
    {
        $this->assertEnabled();

        $amount = $this->positive($amount);
        $terms = $this->terms();
        if (bccomp($amount, $terms['min_amount'], 2) === -1) {
            throw ValidationException::withMessages([
                'amount' => 'The minimum VIP Investment is ₦'.number_format((float) $terms['min_amount'], 2).'.',
            ]);
        }
        if (bccomp($amount, $terms['max_amount'], 2) === 1) {
            throw ValidationException::withMessages([
                'amount' => 'The maximum VIP Investment is ₦'.number_format((float) $terms['max_amount'], 2).'.',
            ]);
        }
        if ($terms['requires_verified_kyc'] && $customer->kyc_status !== 'verified') {
            throw ValidationException::withMessages([
                'amount' => 'Complete identity verification before starting a VIP Investment.',
            ]);
        }

        return DB::transaction(function () use ($customer, $amount, $idempotencyKey, $terms) {
            $existing = VipInvestment::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['investment' => $existing->load('payouts'), 'was_existing' => true];
            }

            $this->banking->accountFor($customer);
            $account = SandboxAccount::where('customer_id', $customer->id)->lockForUpdate()->firstOrFail();

            if (bccomp((string) $account->available_balance, $amount, 2) === -1) {
                throw ValidationException::withMessages([
                    'amount' => 'Insufficient sandbox balance. Add test funds before investing.',
                ]);
            }

            $monthly = bcdiv(bcmul($amount, (string) $terms['monthly_rate'], 8), '1', 2);
            $totalReturn = bcmul($monthly, (string) $terms['tenor_months'], 2);
            $startedAt = now();

            $investment = VipInvestment::create([
                'reference' => VipInvestment::nextReference(),
                'idempotency_key' => $idempotencyKey,
                'customer_id' => $customer->id,
                'sandbox_account_id' => $account->id,
                'principal' => $amount,
                'monthly_rate' => $terms['monthly_rate'],
                'tenor_months' => $terms['tenor_months'],
                'monthly_payout' => $monthly,
                'total_return' => $totalReturn,
                'total_paid' => '0.00',
                'payouts_made' => 0,
                'status' => 'active',
                'started_at' => $startedAt,
                'maturity_at' => $startedAt->copy()->addMonths($terms['tenor_months']),
                'next_payout_at' => $startedAt->copy()->addMonth(),
            ]);

            $balance = bcsub((string) $account->available_balance, $amount, 2);
            $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

            $journal = $this->ledger->post(
                'vip_investment',
                'VIP Investment principal · '.$investment->reference,
                $idempotencyKey.':journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Customer wallet'],
                    ['code' => '2030', 'credit' => $amount, 'memo' => 'VIP Investment principal held'],
                ],
                ['investment_id' => $investment->id, 'customer_id' => $customer->id],
            );

            $transaction = $this->recordWallet($account, [
                'type' => 'vip_investment',
                'direction' => 'debit',
                'amount' => $amount,
                'balance_after' => $balance,
                'bank_journal_entry_id' => $journal->id,
                'narration' => 'VIP Investment · '.$investment->reference,
                'metadata' => ['investment_id' => $investment->id, 'reference' => $investment->reference],
            ], $idempotencyKey.':wallet');

            $investment->update(['sandbox_transaction_id' => $transaction->id]);

            $this->audit->record(
                'vip_investment.started',
                "VIP Investment {$investment->reference} started with ₦{$amount}",
                $investment,
            );

            return ['investment' => $investment->fresh(['payouts']), 'was_existing' => false];
        });
    }

    /**
     * Pay the next scheduled month for one plan. The 12th month also returns
     * the principal and completes the plan.
     */
    public function payNext(VipInvestment $investment): ?VipInvestmentPayout
    {
        $this->assertEnabled();

        return DB::transaction(function () use ($investment) {
            $plan = VipInvestment::whereKey($investment->id)->lockForUpdate()->firstOrFail();
            if ($plan->status !== 'active') {
                return null;
            }

            $sequence = $plan->payouts_made + 1;
            if ($sequence > $plan->tenor_months) {
                return null;
            }

            $existing = $plan->payouts()->where('kind', 'monthly')->where('sequence', $sequence)->first();
            if ($existing) {
                return $existing;
            }

            $account = SandboxAccount::whereKey($plan->sandbox_account_id)->lockForUpdate()->firstOrFail();
            $amount = (string) $plan->monthly_payout;
            $balance = bcadd((string) $account->available_balance, $amount, 2);
            $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

            $key = "vip:{$plan->id}:month:{$sequence}";
            $journal = $this->ledger->post(
                'vip_return',
                "VIP Investment monthly return · {$plan->reference} · month {$sequence}",
                $key.':journal',
                [
                    ['code' => '5200', 'debit' => $amount, 'memo' => 'VIP monthly return expense'],
                    ['code' => '2000', 'credit' => $amount, 'memo' => 'Customer wallet'],
                ],
                ['investment_id' => $plan->id, 'sequence' => $sequence],
            );

            $transaction = $this->recordWallet($account, [
                'type' => 'vip_return',
                'direction' => 'credit',
                'amount' => $amount,
                'balance_after' => $balance,
                'bank_journal_entry_id' => $journal->id,
                'narration' => "VIP monthly return · month {$sequence} of {$plan->tenor_months}",
                'metadata' => ['investment_id' => $plan->id, 'sequence' => $sequence],
            ], $key.':wallet');

            $payout = $plan->payouts()->create([
                'reference' => 'VIPP-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'kind' => 'monthly',
                'sequence' => $sequence,
                'amount' => $amount,
                'status' => 'posted',
                'sandbox_transaction_id' => $transaction->id,
                'bank_journal_entry_id' => $journal->id,
                'paid_at' => now(),
            ]);

            $plan->payouts_made = $sequence;
            $plan->total_paid = bcadd((string) $plan->total_paid, $amount, 2);

            if ($sequence >= $plan->tenor_months) {
                $this->returnPrincipal($plan, $account);
            } else {
                $plan->next_payout_at = $plan->started_at->copy()->addMonths($sequence + 1);
                $plan->save();
            }

            $this->audit->record(
                'vip_investment.payout',
                "VIP Investment {$plan->reference} paid month {$sequence} of ₦{$amount}",
                $payout,
            );

            return $payout->fresh();
        });
    }

    /**
     * Process every plan whose next payout date is due, catching up missed
     * months. Safe to run repeatedly: payouts are locked and idempotent.
     */
    public function processDue(?string $asOf = null): array
    {
        $this->assertEnabled();
        $asOf = $asOf ? \Carbon\CarbonImmutable::parse($asOf) : \Carbon\CarbonImmutable::now();

        $ids = VipInvestment::where('status', 'active')
            ->whereNotNull('next_payout_at')
            ->where('next_payout_at', '<=', $asOf)
            ->orderBy('next_payout_at')
            ->limit(500)
            ->pluck('id');

        $processed = 0;
        $investments = 0;
        $amount = '0.00';

        foreach ($ids as $id) {
            $plan = VipInvestment::find($id);
            if (! $plan) {
                continue;
            }
            $touched = false;
            for ($i = 0; $i < 24; $i++) {
                $plan->refresh();
                if ($plan->status !== 'active' || ! $plan->next_payout_at || $plan->next_payout_at->gt($asOf)) {
                    break;
                }
                $payout = $this->payNext($plan);
                if (! $payout) {
                    break;
                }
                $touched = true;
                $processed++;
                $amount = bcadd($amount, (string) $payout->amount, 2);
            }
            if ($touched) {
                $investments++;
            }
        }

        return ['investments' => $investments, 'payouts' => $processed, 'amount' => $amount];
    }

    /**
     * Sandbox-only demonstration: bring the next payout forward to now and pay
     * one month immediately. Never available in production.
     */
    public function advance(VipInvestment $investment): ?VipInvestmentPayout
    {
        $this->assertEnabled();
        $plan = VipInvestment::whereKey($investment->id)->firstOrFail();
        if ($plan->status !== 'active') {
            throw ValidationException::withMessages(['investment' => 'This plan is no longer active.']);
        }
        $plan->forceFill(['next_payout_at' => now()])->save();

        return $this->payNext($plan);
    }

    public function present(VipInvestment $investment, bool $withSchedule = true): array
    {
        $investment->loadMissing(['payouts', 'customer.user']);
        $paid = $investment->payouts->where('kind', 'monthly')->keyBy('sequence');
        $schedule = [];

        if ($withSchedule) {
            for ($i = 1; $i <= $investment->tenor_months; $i++) {
                $due = $investment->started_at->copy()->addMonths($i);
                $payout = $paid->get($i);
                $schedule[] = [
                    'sequence' => $i,
                    'kind' => 'monthly',
                    'due_at' => $due->toIso8601String(),
                    'amount' => (string) $investment->monthly_payout,
                    'status' => $payout ? 'paid' : ($investment->status === 'active' && $due->lte(now()) ? 'due' : 'upcoming'),
                    'paid_at' => $payout?->paid_at?->toIso8601String(),
                ];
            }
            $schedule[] = [
                'sequence' => $investment->tenor_months + 1,
                'kind' => 'principal',
                'due_at' => $investment->maturity_at->toIso8601String(),
                'amount' => (string) $investment->principal,
                'status' => $investment->principal_returned_at ? 'paid' : ($investment->status === 'active' && $investment->maturity_at->lte(now()) ? 'due' : 'upcoming'),
                'paid_at' => $investment->principal_returned_at?->toIso8601String(),
            ];
        }

        return [
            'id' => $investment->id,
            'reference' => $investment->reference,
            'principal' => (string) $investment->principal,
            'monthly_rate_percent' => (float) $investment->monthly_rate * 100,
            'monthly_payout' => (string) $investment->monthly_payout,
            'tenor_months' => $investment->tenor_months,
            'total_return' => (string) $investment->total_return,
            'total_paid' => (string) $investment->total_paid,
            'payouts_made' => $investment->payouts_made,
            'status' => $investment->status,
            'started_at' => $investment->started_at?->toIso8601String(),
            'maturity_at' => $investment->maturity_at?->toIso8601String(),
            'next_payout_at' => $investment->next_payout_at?->toIso8601String(),
            'principal_returned_at' => $investment->principal_returned_at?->toIso8601String(),
            'schedule' => $schedule,
            'payouts' => $investment->payouts->map(fn (VipInvestmentPayout $payout) => [
                'id' => $payout->id,
                'reference' => $payout->reference,
                'kind' => $payout->kind,
                'sequence' => $payout->sequence,
                'amount' => (string) $payout->amount,
                'status' => $payout->status,
                'paid_at' => $payout->paid_at?->toIso8601String(),
            ])->values()->all(),
            'customer' => $investment->customer ? [
                'id' => $investment->customer->id,
                'reference' => $investment->customer->reference,
                'full_name' => $investment->customer->full_name,
                'phone' => $investment->customer->phone,
                'email' => $investment->customer->email,
            ] : null,
        ];
    }

    private function returnPrincipal(VipInvestment $plan, SandboxAccount $account): void
    {
        $amount = (string) $plan->principal;
        $key = "vip:{$plan->id}:principal";
        $balance = bcadd((string) $account->available_balance, $amount, 2);
        $account->update(['ledger_balance' => $balance, 'available_balance' => $balance]);

        $journal = $this->ledger->post(
            'vip_principal_return',
            'VIP Investment principal returned · '.$plan->reference,
            $key.':journal',
            [
                ['code' => '2030', 'debit' => $amount, 'memo' => 'VIP Investment principal released'],
                ['code' => '2000', 'credit' => $amount, 'memo' => 'Customer wallet'],
            ],
            ['investment_id' => $plan->id],
        );

        $transaction = $this->recordWallet($account, [
            'type' => 'vip_principal',
            'direction' => 'credit',
            'amount' => $amount,
            'balance_after' => $balance,
            'bank_journal_entry_id' => $journal->id,
            'narration' => 'VIP Investment principal returned at maturity',
            'metadata' => ['investment_id' => $plan->id],
        ], $key.':wallet');

        $plan->payouts()->create([
            'reference' => 'VIPP-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
            'kind' => 'principal',
            'sequence' => 1,
            'amount' => $amount,
            'status' => 'posted',
            'sandbox_transaction_id' => $transaction->id,
            'bank_journal_entry_id' => $journal->id,
            'paid_at' => now(),
        ]);

        $plan->forceFill([
            'status' => 'completed',
            'next_payout_at' => null,
            'principal_returned_at' => now(),
            'completed_at' => now(),
        ])->save();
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

    private function positive(string $amount): string
    {
        if (! is_numeric($amount)) {
            throw ValidationException::withMessages(['amount' => 'Enter a valid amount.']);
        }
        $normalised = bcadd($amount, '0', 2);
        if (bccomp($normalised, '0', 2) !== 1) {
            throw ValidationException::withMessages(['amount' => 'Amount must be greater than zero.']);
        }

        return $normalised;
    }
}
