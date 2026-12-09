<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\DailySavingsAccount;
use App\Models\DailySavingsTransaction;
use App\Models\DailyRemittance;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Carbon\CarbonImmutable;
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
                'start_date' => today(),
                'cycle_days' => 30,
                'monthly_deduction' => '1000.00',
                'next_settlement_date' => today()->addDays(30),
            ],
        );
    }

    public function assign(User $officer, Customer $customer, ?User $by = null): void
    {
        DB::table('daily_officer_customers')->upsert([
            ['officer_id' => $officer->id, 'customer_id' => $customer->id, 'assigned_by' => $by?->id, 'active' => true, 'created_at' => now(), 'updated_at' => now()],
        ], ['officer_id', 'customer_id'], ['active', 'assigned_by', 'updated_at']);
        $account = $this->accountFor($customer);
        $account->update(['officer_id' => $officer->id]);
    }

    public function assignedCustomers(User $officer): array
    {
        return DB::table('daily_officer_customers')
            ->join('customers', 'customers.id', '=', 'daily_officer_customers.customer_id')
            ->where('daily_officer_customers.officer_id', $officer->id)
            ->where('daily_officer_customers.active', true)
            ->select('customers.id', 'customers.reference', 'customers.first_name', 'customers.last_name', 'customers.phone')
            ->get()->map(fn ($c) => ['id' => $c->id, 'reference' => $c->reference, 'name' => trim($c->first_name.' '.$c->last_name), 'phone' => $c->phone])->all();
    }

    private function assertAssigned(User $officer, Customer $customer): void
    {
        if (in_array($officer->roleSlug(), ['super_admin', 'admin'], true)) return;
        $hasAssignments = DB::table('daily_officer_customers')->where('officer_id', $officer->id)->exists();
        if ($hasAssignments && ! DB::table('daily_officer_customers')->where('officer_id', $officer->id)->where('customer_id', $customer->id)->where('active', true)->exists()) {
            throw ValidationException::withMessages(['customer' => 'This customer is not assigned to you.']);
        }
    }

    public function credit(Customer $customer, string $amount, User $agent, string $idempotencyKey, ?string $note = null, ?string $collectionDate = null): array
    {
        $this->assertAssigned($agent, $customer);
        $collectionDate = $collectionDate ?: today()->toDateString();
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

        return DB::transaction(function () use ($customer, $amount, $agent, $idempotencyKey, $note, $collectionDate) {
            if (CarbonImmutable::parse($collectionDate)->isAfter(today())) {
                throw ValidationException::withMessages(['collection_date' => 'Collection date cannot be in the future.']);
            }
            $existing = DailySavingsTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = $this->accountFor($customer);
            $account = DailySavingsAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();
            $duplicate = DailySavingsTransaction::where('account_id', $account->id)->whereDate('collection_date', $collectionDate)->exists();
            if ($duplicate) {
                throw ValidationException::withMessages(['collection_date' => 'A collection already exists for this customer on this date.']);
            }
            $next = bcadd((string) $account->balance, $amount, 2);
            $account->update(['balance' => $next]);

            $this->ledger->post(
                'daily_savings_credit',
                $note ?? "Daily savings credit for {$customer->reference}",
                $idempotencyKey.':journal',
                [
                    ['code' => '9010', 'debit' => $amount, 'memo' => 'Cash held by field officer'],
                    ['code' => '2020', 'credit' => $amount, 'memo' => 'Customer daily contribution liability'],
                ],
                ['daily_savings_account_id' => $account->id, 'agent_id' => $agent->id],
            );

            $transaction = DailySavingsTransaction::create([
                'account_id' => $account->id,
                'customer_id' => $customer->id,
                'agent_id' => $agent->id,
                'reference' => 'DSV-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'receipt_number' => 'DR-'.now()->format('Ymd').'-'.Str::upper(Str::random(5)),
                'collection_date' => $collectionDate,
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

        $all = $account->transactions()->get();
        $collected = (string) $all->sum('amount');
        $successfulDays = $all->pluck('collection_date')->filter()->unique()->count();
        $start = $account->start_date ? CarbonImmutable::parse($account->start_date) : CarbonImmutable::parse($account->created_at);
        $elapsedDays = min((int) $account->cycle_days, max(0, $start->diffInDays(today()) + 1));
        $expected = bcmul((string) $account->daily_target, (string) $elapsedDays, 2);
        $payout = bcsub($collected, (string) $account->monthly_deduction, 2);

        return [
            'account' => $this->presentAccount($account),
            'today_total' => bcadd($today, '0', 2),
            'collected_total' => $collected,
            'successful_days' => $successfulDays,
            'missed_days' => max(0, $elapsedDays - $successfulDays),
            'expected_to_date' => $expected,
            'outstanding' => bccomp($expected, $collected, 2) === 1 ? bcsub($expected, $collected, 2) : '0.00',
            'expected_payout' => bccomp($payout, '0', 2) === 1 ? $payout : '0.00',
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
            'monthly_deduction' => $account->monthly_deduction,
            'cycle_days' => $account->cycle_days,
            'start_date' => $account->start_date?->toDateString(),
            'next_settlement_date' => $account->next_settlement_date?->toDateString(),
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
            'receipt_number' => $tx->receipt_number,
            'collection_date' => $tx->collection_date?->toDateString(),
            'remittance_id' => $tx->remittance_id,
            'created_at' => optional($tx->created_at)->toIso8601String(),
        ];
    }

    public function submitRemittance(User $officer, string $businessDate, string $declared, ?string $notes = null): DailyRemittance
    {
        $collections = DailySavingsTransaction::where('agent_id', $officer->id)
            ->whereDate('collection_date', $businessDate)->whereNull('remittance_id')->where('status', 'completed')->get();
        if ($collections->isEmpty()) {
            throw ValidationException::withMessages(['business_date' => 'No unremitted collections exist for this date.']);
        }
        $sum = bcadd((string) $collections->sum('amount'), '0', 2);
        if (bccomp($declared, '0', 2) !== 1 || bccomp($declared, $sum, 2) === 1) {
            throw ValidationException::withMessages(['declared_amount' => "Declared amount must be between 0 and {$sum}."]);
        }

        return DailyRemittance::create([
            'reference' => 'REM-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
            'officer_id' => $officer->id,
            'business_date' => $businessDate,
            'declared_amount' => $declared,
            'status' => 'submitted',
            'notes' => $notes,
            'submitted_at' => now(),
        ]);
    }

    public function verifyRemittance(DailyRemittance $remittance, User $cashier, string $verified, ?string $notes = null): DailyRemittance
    {
        if ($remittance->status !== 'submitted') {
            throw ValidationException::withMessages(['remittance' => 'This remittance has already been reviewed.']);
        }
        if ($remittance->officer_id === $cashier->id) {
            throw ValidationException::withMessages(['remittance' => 'You cannot verify your own remittance.']);
        }
        $difference = bcsub($verified, (string) $remittance->declared_amount, 2);
        $status = bccomp($difference, '0', 2) === 0 ? 'verified' : 'discrepancy';

        $remittance->update([
            'verified_amount' => $verified,
            'difference' => $difference,
            'status' => $status,
            'cashier_id' => $cashier->id,
            'notes' => $notes ?: $remittance->notes,
            'verified_at' => now(),
        ]);

        DailySavingsTransaction::where('agent_id', $remittance->officer_id)
            ->whereDate('collection_date', $remittance->business_date)->whereNull('remittance_id')
            ->update(['remittance_id' => $remittance->id]);

        $this->ledger->post('daily_remittance_verified', "Cash verified for {$remittance->reference}", 'remittance:'.$remittance->id.':verify', [
            ['code' => '1000', 'debit' => $verified, 'memo' => 'Cash received at branch'],
            ['code' => '9010', 'credit' => $verified, 'memo' => 'Clear field cash in transit'],
        ], ['remittance_id' => $remittance->id]);

        AuditLogger::record('daily_savings.remittance', "Remittance {$remittance->reference} verified as {$verified}", $remittance);

        return $remittance->fresh();
    }

    public function officerCashSummary(User $officer, ?string $date = null): array
    {
        $date = $date ?: today()->toDateString();
        $query = DailySavingsTransaction::where('agent_id', $officer->id)->where('status', 'completed');
        $today = (string) (clone $query)->whereDate('collection_date', $date)->sum('amount');
        $unremitted = (string) (clone $query)->whereNull('remittance_id')->sum('amount');
        $remitted = (string) (clone $query)->whereNotNull('remittance_id')->sum('amount');

        return ['business_date' => $date, 'collected_today' => bcadd($today, '0', 2), 'awaiting_remittance' => bcadd($unremitted, '0', 2), 'remitted' => bcadd($remitted, '0', 2)];
    }

    public function remittances(?User $officer = null): array
    {
        return DailyRemittance::with('officer')->when($officer, fn ($q) => $q->where('officer_id', $officer->id))->latest()->limit(50)->get()->map(fn (DailyRemittance $r) => [
            'id' => $r->id, 'reference' => $r->reference, 'officer' => $r->officer?->name, 'business_date' => $r->business_date?->toDateString(),
            'declared_amount' => $r->declared_amount, 'verified_amount' => $r->verified_amount, 'difference' => $r->difference,
            'status' => $r->status, 'submitted_at' => optional($r->submitted_at)->toIso8601String(), 'verified_at' => optional($r->verified_at)->toIso8601String(),
        ])->all();
    }

    public function recentCredits(int $limit = 50): array
    {
        return DailySavingsTransaction::with(['agent', 'customer'])->latest()->limit($limit)->get()
            ->map(fn (DailySavingsTransaction $tx) => $this->presentTransaction($tx) + ['customer' => $tx->customer?->full_name, 'customer_reference' => $tx->customer?->reference])->all();
    }
}
