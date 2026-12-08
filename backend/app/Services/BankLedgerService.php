<?php

namespace App\Services;

use App\Models\BankJournalEntry;
use App\Models\BankLedgerAccount;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BankLedgerService
{
    /**
     * Post a balanced journal entry.
     *
     * @param array<int, array{code:string,debit?:string,credit?:string,memo?:string}> $lines
     */
    public function post(
        string $type,
        string $description,
        string $idempotencyKey,
        array $lines,
        array $metadata = [],
    ): BankJournalEntry {
        $existing = BankJournalEntry::where('idempotency_key', $idempotencyKey)->first();
        if ($existing) {
            return $existing;
        }

        $normalised = [];
        $totalDebit = '0.00';
        $totalCredit = '0.00';
        $codes = [];

        foreach ($lines as $line) {
            $debit = $this->money($line['debit'] ?? '0');
            $credit = $this->money($line['credit'] ?? '0');
            if (bccomp($debit, '0', 2) === 1 && bccomp($credit, '0', 2) === 1) {
                throw ValidationException::withMessages(['journal' => 'A journal line cannot contain both debit and credit.']);
            }
            if (bccomp($debit, '0', 2) !== 1 && bccomp($credit, '0', 2) !== 1) {
                throw ValidationException::withMessages(['journal' => 'A journal line must contain a debit or a credit.']);
            }
            $totalDebit = bcadd($totalDebit, $debit, 2);
            $totalCredit = bcadd($totalCredit, $credit, 2);
            $codes[] = $line['code'];
            $normalised[] = [
                'account_code' => $line['code'],
                'debit' => $debit,
                'credit' => $credit,
                'memo' => $line['memo'] ?? $description,
            ];
        }

        if (bccomp($totalDebit, $totalCredit, 2) !== 0) {
            throw ValidationException::withMessages(['journal' => 'Journal entry is not balanced.']);
        }
        if (bccomp($totalDebit, '0', 2) !== 1) {
            throw ValidationException::withMessages(['journal' => 'Journal entry must be greater than zero.']);
        }

        $known = BankLedgerAccount::whereIn('code', array_unique($codes))->pluck('code')->all();
        $missing = array_diff(array_unique($codes), $known);
        if ($missing !== []) {
            throw ValidationException::withMessages(['journal' => 'Unknown ledger account: '.implode(', ', $missing).'.']);
        }

        return DB::transaction(function () use ($type, $description, $idempotencyKey, $normalised, $totalDebit, $metadata) {
            $entry = BankJournalEntry::create([
                'reference' => 'BJ-'.now()->format('Ymd').'-'.Str::upper(Str::random(8)),
                'idempotency_key' => $idempotencyKey,
                'type' => $type,
                'description' => $description,
                'amount' => $totalDebit,
                'status' => 'posted',
                'posted_at' => now(),
                'metadata' => $metadata ?: null,
            ]);

            foreach ($normalised as $line) {
                $entry->lines()->create($line);
            }

            return $entry;
        });
    }

    public function accountBalance(string $code): string
    {
        $account = BankLedgerAccount::find($code);
        if (! $account) {
            return '0.00';
        }
        $debit = (string) $account->lines()->sum('debit');
        $credit = (string) $account->lines()->sum('credit');

        return $account->normal_balance === 'debit'
            ? bcsub($debit, $credit, 2)
            : bcsub($credit, $debit, 2);
    }

    public function trialBalance(): array
    {
        $accounts = BankLedgerAccount::orderBy('code')->get()->map(function (BankLedgerAccount $account) {
            $debit = (string) $account->lines()->sum('debit');
            $credit = (string) $account->lines()->sum('credit');
            $balance = $account->normal_balance === 'debit'
                ? bcsub($debit, $credit, 2)
                : bcsub($credit, $debit, 2);

            return [
                'code' => $account->code,
                'name' => $account->name,
                'type' => $account->type,
                'normal_balance' => $account->normal_balance,
                'debit' => bcadd($debit, '0', 2),
                'credit' => bcadd($credit, '0', 2),
                'balance' => $balance,
            ];
        });

        $totalDebit = '0.00';
        $totalCredit = '0.00';
        foreach ($accounts as $account) {
            $totalDebit = bcadd($totalDebit, $account['debit'], 2);
            $totalCredit = bcadd($totalCredit, $account['credit'], 2);
        }

        return [
            'accounts' => $accounts->all(),
            'total_debit' => $totalDebit,
            'total_credit' => $totalCredit,
            'balanced' => bccomp($totalDebit, $totalCredit, 2) === 0,
            'difference' => bcsub($totalDebit, $totalCredit, 2),
        ];
    }

    private function money(string $value): string
    {
        if (! is_numeric($value)) {
            throw ValidationException::withMessages(['journal' => 'Invalid amount in journal line.']);
        }

        return bcadd($value, '0', 2);
    }
}
