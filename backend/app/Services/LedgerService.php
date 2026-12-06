<?php

namespace App\Services;

use App\Models\LedgerAccount;
use App\Models\LedgerTransaction;
use App\Models\Loan;
use App\Models\PaymentRecord;
use App\Models\SecurityDeposit;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

class LedgerService
{
    public const ACCOUNTS = [
        '1000' => ['Cash and Bank', 'asset', 'debit'],
        '1100' => ['Loan Receivable', 'asset', 'debit'],
        '2000' => ['Security Deposits Held', 'liability', 'credit'],
        '3000' => ['Interest Income', 'income', 'credit'],
        '3010' => ['Insurance Income', 'income', 'credit'],
        '3020' => ['Annual Charge Income', 'income', 'credit'],
        '4000' => ['Business Equity', 'equity', 'credit'],
        '5000' => ['Bad Debt and Write-offs', 'expense', 'debit'],
        '5100' => ['Provider and Collection Fees', 'expense', 'debit'],
    ];

    /**
     * Post a balanced, immutable ledger transaction.
     *
     * @param array<int, array{code:string,debit?:string,credit?:string,memo?:string}> $entries
     */
    public function post(
        string $type,
        string $description,
        array $entries,
        string $idempotencyKey,
        ?object $source = null,
        bool $isTest = false,
        array $metadata = []
    ): LedgerTransaction {
        $existing = LedgerTransaction::where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $existing;
        }

        $accounts = LedgerAccount::whereIn('code', collect($entries)->pluck('code'))->get()->keyBy('code');
        $totalDebit = '0.00';
        $totalCredit = '0.00';
        $normalised = [];

        foreach ($entries as $entry) {
            $account = $accounts[$entry['code']] ?? null;
            if (! $account) {
                throw new InvalidArgumentException("Unknown ledger account {$entry['code']}.");
            }

            $debit = $this->money($entry['debit'] ?? '0');
            $credit = $this->money($entry['credit'] ?? '0');
            if (bccomp($debit, '0', 2) === 1 && bccomp($credit, '0', 2) === 1) {
                throw new InvalidArgumentException('A ledger line cannot contain both a debit and a credit.');
            }
            if (bccomp($debit, '0', 2) !== 1 && bccomp($credit, '0', 2) !== 1) {
                throw new InvalidArgumentException('A ledger line must contain a debit or a credit.');
            }

            $totalDebit = bcadd($totalDebit, $debit, 2);
            $totalCredit = bcadd($totalCredit, $credit, 2);
            $normalised[] = [
                'ledger_account_id' => $account->id,
                'debit' => $debit,
                'credit' => $credit,
                'memo' => $entry['memo'] ?? $description,
            ];
        }

        if (bccomp($totalDebit, $totalCredit, 2) !== 0) {
            throw new InvalidArgumentException("Unbalanced ledger transaction: debit {$totalDebit}, credit {$totalCredit}.");
        }
        if (bccomp($totalDebit, '0', 2) !== 1) {
            throw new InvalidArgumentException('Ledger transaction must be greater than zero.');
        }

        return DB::transaction(function () use ($type, $description, $normalised, $totalDebit, $idempotencyKey, $source, $isTest, $metadata) {
            $transaction = LedgerTransaction::create([
                'reference' => 'LGR-'.Str::upper(Str::random(10)),
                'idempotency_key' => $idempotencyKey,
                'type' => $type,
                'description' => $description,
                'amount' => $totalDebit,
                'currency' => config('lending.currency'),
                'status' => 'posted',
                'source_type' => $source ? get_class($source) : null,
                'source_id' => $source?->getKey(),
                'posted_by' => auth()->id(),
                'posted_at' => now(),
                'is_test' => $isTest,
                'metadata' => $metadata ?: null,
            ]);

            foreach ($normalised as $line) {
                $transaction->entries()->create($line);
            }

            return $transaction;
        });
    }

    public function recordDisbursement(Loan $loan, bool $depositWithheld = true): LedgerTransaction
    {
        $net = $depositWithheld
            ? bcsub((string) $loan->principal, (string) $loan->security_deposit_amount, 2)
            : (string) $loan->principal;

        $entries = [
            ['code' => '1100', 'debit' => (string) $loan->principal, 'memo' => "Loan receivable {$loan->reference}"],
            ['code' => '1000', 'credit' => $net, 'memo' => 'Disbursement to borrower'],
        ];
        if ($depositWithheld && bccomp((string) $loan->security_deposit_amount, '0', 2) === 1) {
            $entries[] = ['code' => '2000', 'credit' => (string) $loan->security_deposit_amount, 'memo' => 'Refundable security deposit held'];
        }

        return $this->post(
            'disbursement',
            "Disbursement for loan {$loan->reference}",
            $entries,
            "loan-disbursement-{$loan->id}",
            $loan,
            (bool) $loan->is_test,
            ['loan_reference' => $loan->reference, 'environment' => $loan->environment]
        );
    }

    public function recordRepayment(PaymentRecord $payment): LedgerTransaction
    {
        $byComponent = $payment->allocations()
            ->selectRaw('component, SUM(amount) as total')
            ->groupBy('component')
            ->pluck('total', 'component');

        $entries = [
            ['code' => '1000', 'debit' => (string) $payment->amount, 'memo' => "Repayment {$payment->reference}"],
        ];
        $map = [
            'principal' => '1100',
            'interest' => '3000',
            'insurance' => '3010',
            'annual_charge' => '3020',
        ];
        foreach ($map as $component => $code) {
            $amount = (string) ($byComponent[$component] ?? '0');
            if (bccomp($this->money($amount), '0', 2) === 1) {
                $entries[] = ['code' => $code, 'credit' => $amount, 'memo' => ucfirst(str_replace('_', ' ', $component))];
            }
        }

        return $this->post(
            'repayment',
            "Repayment for loan {$payment->loan->reference}",
            $entries,
            "payment-{$payment->id}",
            $payment,
            (bool) $payment->is_test,
            ['receipt' => $payment->receipt_number]
        );
    }

    public function recordDepositRefund(SecurityDeposit $deposit): LedgerTransaction
    {
        return $this->post(
            'security_deposit_refund',
            "Security deposit refund {$deposit->reference}",
            [
                ['code' => '2000', 'debit' => (string) $deposit->amount_collected, 'memo' => 'Release deposit liability'],
                ['code' => '1000', 'credit' => (string) $deposit->amount_collected, 'memo' => 'Refund to customer'],
            ],
            "deposit-refund-{$deposit->id}",
            $deposit,
            (bool) $deposit->loan?->is_test
        );
    }

    public function reverse(LedgerTransaction $transaction, ?string $reason = null): LedgerTransaction
    {
        if ($transaction->status === 'reversed') {
            return $transaction;
        }

        $swap = $transaction->entries->map(fn ($entry) => [
            'code' => $entry->account->code,
            'debit' => (string) $entry->credit,
            'credit' => (string) $entry->debit,
            'memo' => 'Reversal: '.$entry->memo,
        ])->all();

        $reversal = $this->post(
            'reversal',
            'Reversal of '.$transaction->reference.($reason ? ": {$reason}" : ''),
            $swap,
            "reversal-{$transaction->id}",
            $transaction,
            (bool) $transaction->is_test,
            ['reversed_reference' => $transaction->reference]
        );

        $transaction->update(['status' => 'reversed']);

        return $reversal;
    }

    private function money(string $value): string
    {
        return app(LoanCalculator::class)->money($value);
    }
}
