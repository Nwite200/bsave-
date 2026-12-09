<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Loan;
use App\Models\SandboxAccount;
use App\Models\SandboxBeneficiary;
use App\Models\SandboxTransaction;
use App\Models\SavingsGoal;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class SandboxBankingService
{
    public function __construct(
        private readonly RepaymentService $repayments,
        private readonly AuditLogger $audit,
        private readonly BankLedgerService $bankLedger,
    ) {}

    public function enabled(): bool
    {
        return config('banking.mode') === 'sandbox' && ! app()->environment('production');
    }

    public function assertEnabled(): void
    {
        if (! $this->enabled()) {
            abort(423, 'Banking is not enabled. A licensed partner must be configured before money can move.');
        }
    }

    public function accountFor(Customer $customer): SandboxAccount
    {
        $existing = $customer->sandboxAccount()->first();
        if ($existing) {
            return $existing;
        }

        $prefix = (string) config('banking.sandbox.account_prefix', 'SBX');

        return SandboxAccount::firstOrCreate(
            ['customer_id' => $customer->id],
            [
                'reference' => 'SBA-'.Str::upper(Str::random(10)),
                'account_number' => $prefix.str_pad((string) $customer->id, 8, '0', STR_PAD_LEFT),
                'account_name' => $customer->full_name,
                'currency' => config('banking.sandbox.currency', 'NGN'),
                'ledger_balance' => '0.00',
                'available_balance' => '0.00',
                'status' => 'active',
                'is_sandbox' => true,
            ],
        );
    }

    public function deposit(Customer $customer, string $amount, string $idempotencyKey, ?string $narration = null): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');
        $this->assertMax($amount, (string) config('banking.sandbox.max_deposit', '1000000.00'), 'amount');

        return DB::transaction(function () use ($customer, $amount, $idempotencyKey, $narration) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = SandboxAccount::where('customer_id', $customer->id)->lockForUpdate()->first()
                ?? $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $next = bcadd((string) $account->ledger_balance, $amount, 2);
            if (bccomp($next, (string) config('banking.sandbox.max_balance', '5000000.00'), 2) === 1) {
                throw ValidationException::withMessages(['amount' => 'This sandbox account has reached its test funding limit.']);
            }

            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);

            $journal = $this->bankLedger->post(
                'sandbox_deposit',
                $narration ?? 'Sandbox test funding',
                $idempotencyKey.':journal',
                [
                    ['code' => '1000', 'debit' => $amount, 'memo' => 'Sandbox funding received'],
                    ['code' => '2000', 'credit' => $amount, 'memo' => 'Customer wallet liability'],
                ],
                ['wallet_account_id' => $account->id],
            );

            $transaction = $this->record($account, [
                'type' => 'deposit',
                'direction' => 'credit',
                'amount' => $amount,
                'direction_key' => 'cr',
                'narration' => $narration ?? 'Sandbox test funding',
                'balance_after' => $next,
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey);

            $this->audit->record('sandbox.deposit', "Sandbox deposit {$transaction->reference} of {$amount}", $transaction);

            return ['transaction' => $transaction, 'was_existing' => false];
        });
    }

    public function withdraw(Customer $customer, string $amount, string $idempotencyKey, string $destination, ?string $narration = null): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');
        $this->assertMax($amount, (string) config('banking.sandbox.max_withdrawal', '1000000.00'), 'amount');

        return DB::transaction(function () use ($customer, $amount, $idempotencyKey, $destination, $narration) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $this->assertFunds($account, $amount);
            $this->assertWithinLimits($account, $amount);
            $next = bcsub((string) $account->ledger_balance, $amount, 2);
            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);

            $journal = $this->bankLedger->post(
                'sandbox_withdrawal',
                $narration ?? "Sandbox withdrawal to {$destination}",
                $idempotencyKey.':journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Customer wallet liability'],
                    ['code' => '1000', 'credit' => $amount, 'memo' => 'Sandbox payout'],
                ],
                ['wallet_account_id' => $account->id],
            );

            $transaction = $this->record($account, [
                'type' => 'withdrawal',
                'direction' => 'debit',
                'amount' => $amount,
                'direction_key' => 'dr',
                'counterparty_name' => $destination,
                'narration' => $narration ?? "Sandbox withdrawal to {$destination}",
                'balance_after' => $next,
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey);

            $this->audit->record('sandbox.withdrawal', "Sandbox withdrawal {$transaction->reference} of {$amount}", $transaction);

            return ['transaction' => $transaction, 'was_existing' => false];
        });
    }

    public function transfer(Customer $customer, string $recipientAccountNumber, string $amount, string $idempotencyKey, ?string $narration = null): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');
        $this->assertMax($amount, (string) config('banking.sandbox.max_transfer', '1000000.00'), 'amount');
        $recipientAccountNumber = trim($recipientAccountNumber);

        return DB::transaction(function () use ($customer, $recipientAccountNumber, $amount, $idempotencyKey, $narration) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey.':out')->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $sender = $this->accountFor($customer);
            $recipient = SandboxAccount::where('account_number', $recipientAccountNumber)->first();
            if (! $recipient) {
                throw ValidationException::withMessages(['account_number' => 'No sandbox account matches that account number.']);
            }
            if ($recipient->id === $sender->id) {
                throw ValidationException::withMessages(['account_number' => 'You cannot send money to the same account.']);
            }

            // Lock both accounts in a stable order to avoid deadlocks.
            $ids = [$sender->id, $recipient->id];
            sort($ids);
            $locked = SandboxAccount::whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $sender = $locked[$sender->id];
            $recipient = $locked[$recipient->id];

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey.':out')->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $this->assertFunds($sender, $amount);
            $this->assertWithinLimits($sender, $amount);

            $senderNext = bcsub((string) $sender->ledger_balance, $amount, 2);
            $recipientNext = bcadd((string) $recipient->ledger_balance, $amount, 2);

            $sender->update(['ledger_balance' => $senderNext, 'available_balance' => $senderNext]);
            $recipient->update(['ledger_balance' => $recipientNext, 'available_balance' => $recipientNext]);

            $journal = $this->bankLedger->post(
                'sandbox_transfer',
                $narration ?? 'Sandbox internal transfer',
                $idempotencyKey.':journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Sender wallet'],
                    ['code' => '2000', 'credit' => $amount, 'memo' => 'Recipient wallet'],
                ],
                ['sender_account_id' => $sender->id, 'recipient_account_id' => $recipient->id],
            );

            $out = $this->record($sender, [
                'type' => 'transfer_out',
                'direction' => 'debit',
                'amount' => $amount,
                'direction_key' => 'out',
                'counterparty_account_id' => $recipient->id,
                'counterparty_name' => $recipient->account_name,
                'counterparty_account_number' => $recipient->account_number,
                'narration' => $narration ?? 'Sandbox transfer',
                'balance_after' => $senderNext,
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey.':out');

            $this->record($recipient, [
                'type' => 'transfer_in',
                'direction' => 'credit',
                'amount' => $amount,
                'direction_key' => 'in',
                'counterparty_account_id' => $sender->id,
                'counterparty_name' => $sender->account_name,
                'counterparty_account_number' => $sender->account_number,
                'narration' => $narration ?? 'Sandbox transfer received',
                'balance_after' => $recipientNext,
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey.':in');

            $this->audit->record('sandbox.transfer', "Sandbox transfer {$out->reference} of {$amount}", $out);

            return ['transaction' => $out, 'was_existing' => false];
        });
    }

    public function payBill(Customer $customer, string $amount, string $idempotencyKey, string $provider, string $identifier, ?string $narration = null, array $metadata = []): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');
        $this->assertMax($amount, (string) config('banking.sandbox.max_bill', '1000000.00'), 'amount');

        return DB::transaction(function () use ($customer, $amount, $idempotencyKey, $provider, $identifier, $narration, $metadata) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $this->assertFunds($account, $amount);
            $this->assertWithinLimits($account, $amount);

            $next = bcsub((string) $account->ledger_balance, $amount, 2);
            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);

            $journal = $this->bankLedger->post(
                'sandbox_bill_payment',
                $narration ?? "Sandbox bill payment to {$provider}",
                $idempotencyKey.':journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Customer wallet'],
                    ['code' => '9000', 'credit' => $amount, 'memo' => 'Bill payment settlement due'],
                ],
                ['wallet_account_id' => $account->id, 'bill_provider' => $provider, 'bill_identifier' => $identifier] + $metadata,
            );

            $transaction = $this->record($account, [
                'type' => 'bill_payment',
                'direction' => 'debit',
                'amount' => $amount,
                'direction_key' => 'bill',
                'counterparty_name' => $provider,
                'counterparty_account_number' => $identifier,
                'narration' => $narration ?? "Sandbox bill payment to {$provider}",
                'balance_after' => $next,
                'metadata' => ['bill_provider' => $provider, 'bill_identifier' => $identifier] + $metadata,
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey);

            $this->audit->record('sandbox.bill_payment', "Sandbox bill payment {$transaction->reference} of {$amount} to {$provider}", $transaction);

            return ['transaction' => $transaction, 'was_existing' => false];
        });
    }

    /** @return array<int, array<string, string>> */
    public function banks(): array
    {
        return config('banks', []);
    }

    public function resolveBankAccount(string $bankCode, string $accountNumber): array
    {
        $bank = collect($this->banks())->firstWhere('code', $bankCode);
        if (! $bank) {
            throw ValidationException::withMessages(['bank_code' => 'Select a supported Nigerian bank.']);
        }
        $accountNumber = preg_replace('/\D+/', '', $accountNumber) ?? '';
        if (strlen($accountNumber) !== 10) {
            throw ValidationException::withMessages(['account_number' => 'Enter a valid 10-digit NUBAN account number.']);
        }

        $names = ['VIVIAN CHIAMAKA IBE', 'CHIKA HELEN NWABUEZE', 'ADEBAYO OLUWASEUN', 'NGOZI ADAEZE EZE', 'MUSA IBRAHIM ALIYU', 'BLESSING OSAS IGBINEDION', 'TUNDE ADEYEMI', 'FATIMA SADIYA YUSUF'];
        $name = $names[abs(crc32($bankCode.'|'.$accountNumber)) % count($names)];

        return [
            'bank_code' => $bankCode,
            'bank_name' => $bank['name'],
            'account_number' => $accountNumber,
            'account_name' => $name,
            'verified' => true,
            'sandbox' => true,
        ];
    }

    public function externalTransfer(Customer $customer, string $bankCode, string $accountNumber, string $amount, string $idempotencyKey, ?string $narration = null): array
    {
        $this->assertEnabled();
        $resolved = $this->resolveBankAccount($bankCode, $accountNumber);
        $amount = $this->positive($amount, 'amount');
        $this->assertMax($amount, (string) config('banking.sandbox.max_transfer', '1000000.00'), 'amount');
        $idempotencyKey = $idempotencyKey.':bank';

        return DB::transaction(function () use ($customer, $resolved, $amount, $idempotencyKey, $narration) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();
            $this->assertFunds($account, $amount);
            $this->assertWithinLimits($account, $amount);

            $next = bcsub((string) $account->ledger_balance, $amount, 2);
            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);

            $journal = $this->bankLedger->post(
                'sandbox_bank_transfer',
                $narration ?? "Transfer to {$resolved['bank_name']}",
                $idempotencyKey.':journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Customer wallet'],
                    ['code' => '9000', 'credit' => $amount, 'memo' => 'Partner settlement due'],
                ],
                ['wallet_account_id' => $account->id, 'bank_code' => $resolved['bank_code']],
            );

            $transaction = $this->record($account, [
                'type' => 'transfer_out',
                'direction' => 'debit',
                'amount' => $amount,
                'direction_key' => 'bankout',
                'counterparty_name' => $resolved['account_name'],
                'counterparty_account_number' => $resolved['account_number'],
                'narration' => $narration ?? "Transfer to {$resolved['bank_name']} · {$resolved['account_number']}",
                'balance_after' => $next,
                'metadata' => ['external' => true, 'bank_code' => $resolved['bank_code'], 'bank_name' => $resolved['bank_name'], 'account_name' => $resolved['account_name']],
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey);

            $this->audit->record('sandbox.bank_transfer', "Sandbox bank transfer {$transaction->reference} of {$amount} to {$resolved['bank_name']}", $transaction);

            return ['transaction' => $transaction, 'was_existing' => false, 'bank' => $resolved];
        });
    }

    public function fundGoal(Customer $customer, SavingsGoal $goal, string $amount, string $idempotencyKey, ?string $narration = null): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');

        return DB::transaction(function () use ($customer, $goal, $amount, $idempotencyKey, $narration) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey.':savings')->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $account = $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();
            $goal = SavingsGoal::whereKey($goal->id)->lockForUpdate()->firstOrFail();

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey.':savings')->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $this->assertFunds($account, $amount);
            $this->assertWithinLimits($account, $amount);
            $next = bcsub((string) $account->ledger_balance, $amount, 2);
            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);
            $goal->increment('sandbox_balance', (float) $amount);

            $journal = $this->bankLedger->post(
                'sandbox_savings_funding',
                $narration ?? "Sandbox savings funding for {$goal->reference}",
                $idempotencyKey.':savings:journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Customer wallet'],
                    ['code' => '2010', 'credit' => $amount, 'memo' => 'Customer savings liability'],
                ],
                ['savings_goal_id' => $goal->id],
            );

            $transaction = $this->record($account, [
                'type' => 'savings_in',
                'direction' => 'debit',
                'amount' => $amount,
                'direction_key' => 'savings',
                'counterparty_name' => $goal->name,
                'narration' => $narration ?? "Sandbox savings funding for {$goal->reference}",
                'balance_after' => $next,
                'metadata' => ['savings_goal_id' => $goal->id, 'savings_goal_reference' => $goal->reference],
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey.':savings');

            $goal->contributions()->create([
                'customer_id' => $goal->customer_id,
                'amount' => $amount,
                'source' => 'sandbox_wallet',
                'status' => 'funded',
                'contributed_at' => now()->toDateString(),
                'note' => $narration,
            ]);

            $this->audit->record('sandbox.savings_funded', "Sandbox savings {$amount} funded {$goal->reference}", $transaction);

            return ['transaction' => $transaction, 'was_existing' => false, 'goal' => $goal->fresh()];
        });
    }

    public function withdrawGoal(Customer $customer, SavingsGoal $goal, string $amount, string $idempotencyKey, ?string $narration = null): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');

        return DB::transaction(function () use ($customer, $goal, $amount, $idempotencyKey, $narration) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey.':savings_out')->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true];
            }

            $goal = SavingsGoal::whereKey($goal->id)->lockForUpdate()->firstOrFail();
            if (bccomp((string) $goal->sandbox_balance, $amount, 2) === -1) {
                throw ValidationException::withMessages(['amount' => 'That amount is more than the sandbox savings balance.']);
            }

            $account = $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey.':savings_out')->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $next = bcadd((string) $account->ledger_balance, $amount, 2);
            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);
            $goal->decrement('sandbox_balance', (float) $amount);

            $journal = $this->bankLedger->post(
                'sandbox_savings_withdrawal',
                $narration ?? "Sandbox savings withdrawal from {$goal->reference}",
                $idempotencyKey.':savings_out:journal',
                [
                    ['code' => '2010', 'debit' => $amount, 'memo' => 'Customer savings liability'],
                    ['code' => '2000', 'credit' => $amount, 'memo' => 'Customer wallet'],
                ],
                ['savings_goal_id' => $goal->id],
            );

            $transaction = $this->record($account, [
                'type' => 'savings_out',
                'direction' => 'credit',
                'amount' => $amount,
                'direction_key' => 'savings_out',
                'counterparty_name' => $goal->name,
                'narration' => $narration ?? "Sandbox savings withdrawal from {$goal->reference}",
                'balance_after' => $next,
                'metadata' => ['savings_goal_id' => $goal->id, 'savings_goal_reference' => $goal->reference],
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey.':savings_out');

            $goal->contributions()->create([
                'customer_id' => $goal->customer_id,
                'amount' => bcsub('0', $amount, 2),
                'source' => 'sandbox_wallet',
                'status' => 'withdrawn',
                'contributed_at' => now()->toDateString(),
                'note' => $narration ?? 'Sandbox savings withdrawal',
            ]);

            $this->audit->record('sandbox.savings_withdrawn', "Sandbox savings {$amount} withdrawn {$goal->reference}", $transaction);

            return ['transaction' => $transaction, 'was_existing' => false, 'goal' => $goal->fresh()];
        });
    }

    public function repayLoan(Customer $customer, Loan $loan, string $amount, string $idempotencyKey, User $user): array
    {
        $this->assertEnabled();
        $amount = $this->positive($amount, 'amount');

        return DB::transaction(function () use ($customer, $loan, $amount, $idempotencyKey, $user) {
            $existing = SandboxTransaction::where('idempotency_key', $idempotencyKey.':loan')->first();
            if ($existing) {
                return ['transaction' => $existing, 'was_existing' => true, 'payment' => null];
            }

            $account = $this->accountFor($customer);
            $account = SandboxAccount::whereKey($account->id)->lockForUpdate()->firstOrFail();

            $raced = SandboxTransaction::where('idempotency_key', $idempotencyKey)->first();
            if ($raced) {
                return ['transaction' => $raced, 'was_existing' => true];
            }

            $this->assertFunds($account, $amount);
            $this->assertWithinLimits($account, $amount);
            $next = bcsub((string) $account->ledger_balance, $amount, 2);
            $account->update(['ledger_balance' => $next, 'available_balance' => $next]);

            $journal = $this->bankLedger->post(
                'sandbox_loan_repayment',
                "Sandbox loan repayment {$loan->reference}",
                $idempotencyKey.':loan:journal',
                [
                    ['code' => '2000', 'debit' => $amount, 'memo' => 'Customer wallet'],
                    ['code' => '1000', 'credit' => $amount, 'memo' => 'Loan repayment settlement'],
                ],
                ['loan_id' => $loan->id],
            );

            $transaction = $this->record($account, [
                'type' => 'loan_repayment',
                'direction' => 'debit',
                'amount' => $amount,
                'direction_key' => 'loan',
                'counterparty_name' => 'Loan '.$loan->reference,
                'narration' => "Sandbox loan repayment {$loan->reference}",
                'balance_after' => $next,
                'metadata' => ['loan_id' => $loan->id, 'loan_reference' => $loan->reference],
                'bank_journal_entry_id' => $journal->id,
            ], $idempotencyKey.':loan');

            $result = $this->repayments->confirm($loan, [
                'amount' => $amount,
                'idempotency_key' => 'sandbox-loan-'.$idempotencyKey,
                'method' => 'sandbox_wallet',
                'provider' => 'sandbox',
                'paid_at' => now(),
                'notes' => 'Paid from sandbox wallet',
            ], $user);

            $this->audit->record('sandbox.loan_repayment', "Sandbox loan repayment {$amount} {$loan->reference}", $transaction);

            return [
                'transaction' => $transaction,
                'was_existing' => false,
                'payment' => $result['payment'],
            ];
        });
    }

    public function statement(Customer $customer, string $from, string $to): array
    {
        $this->assertEnabled();
        $account = $this->accountFor($customer);
        $start = \Carbon\CarbonImmutable::parse($from)->startOfDay();
        $end = \Carbon\CarbonImmutable::parse($to)->endOfDay();

        $transactions = $account->transactions()
            ->whereBetween('created_at', [$start, $end])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $credits = '0.00';
        $debits = '0.00';
        foreach ($transactions as $transaction) {
            if ($transaction->direction === 'credit') {
                $credits = bcadd($credits, (string) $transaction->amount, 2);
            } else {
                $debits = bcadd($debits, (string) $transaction->amount, 2);
            }
        }

        $closing = (string) $account->ledger_balance;
        $opening = bcsub(bcadd($closing, $debits, 2), $credits, 2);

        return [
            'account' => $this->presentAccount($account),
            'from' => $start->toDateString(),
            'to' => $end->toDateString(),
            'opening_balance' => $opening,
            'closing_balance' => $closing,
            'total_credits' => $credits,
            'total_debits' => $debits,
            'transactions' => $transactions->map(fn (SandboxTransaction $transaction) => $this->presentTransaction($transaction))->all(),
            'disclosure' => 'Sandbox statement. Not a bank statement and not a partner-confirmed record.',
        ];
    }

    public function summary(Customer $customer): array
    {
        $this->assertEnabled();
        $account = $this->accountFor($customer);
        $monthStart = now()->startOfMonth();

        $moneyIn = (string) $account->transactions()
            ->where('direction', 'credit')->where('created_at', '>=', $monthStart)->sum('amount');
        $moneyOut = (string) $account->transactions()
            ->where('direction', 'debit')->where('created_at', '>=', $monthStart)->sum('amount');

        return [
            'mode' => 'sandbox',
            'label' => (string) config('banking.sandbox.label', 'Sandbox banking'),
            'account' => $this->presentAccount($account),
            'month' => [
                'money_in' => bcadd($moneyIn, '0', 2),
                'money_out' => bcadd($moneyOut, '0', 2),
            ],
            'savings_funded' => (string) $customer->savingsGoals()->sum('sandbox_balance'),
            'recent' => $account->transactions()->limit(8)->get()->map(fn (SandboxTransaction $t) => $this->presentTransaction($t))->all(),
        ];
    }

    public function presentAccount(SandboxAccount $account): array
    {
        return [
            'id' => $account->id,
            'reference' => $account->reference,
            'account_number' => $account->account_number,
            'account_name' => $account->account_name,
            'currency' => $account->currency,
            'ledger_balance' => $account->ledger_balance,
            'available_balance' => $account->available_balance,
            'status' => $account->status,
            'is_sandbox' => true,
            'tier' => $account->tier,
            'per_transaction_limit' => $account->per_transaction_limit,
            'daily_out_limit' => $account->daily_out_limit,
            'monthly_out_limit' => $account->monthly_out_limit,
        ];
    }

    public function presentTransaction(SandboxTransaction $transaction): array
    {
        return [
            'id' => $transaction->id,
            'reference' => $transaction->reference,
            'type' => $transaction->type,
            'direction' => $transaction->direction,
            'amount' => $transaction->amount,
            'fee' => $transaction->fee,
            'balance_after' => $transaction->balance_after,
            'status' => $transaction->status,
            'counterparty_name' => $transaction->counterparty_name,
            'counterparty_account_number' => $transaction->counterparty_account_number,
            'narration' => $transaction->narration,
            'metadata' => $transaction->metadata,
            'created_at' => $transaction->created_at?->toIso8601String(),
        ];
    }

    public function lookup(string $accountNumber): ?array
    {
        $this->assertEnabled();
        $account = SandboxAccount::where('account_number', trim($accountNumber))->first();

        return $account ? [
            'account_number' => $account->account_number,
            'account_name' => $account->account_name,
            'bank_name' => 'Budget S Bank Sandbox',
        ] : null;
    }

    public function saveBeneficiary(Customer $customer, string $name, string $accountNumber): SandboxBeneficiary
    {
        return SandboxBeneficiary::updateOrCreate(
            ['customer_id' => $customer->id, 'account_number' => trim($accountNumber)],
            ['name' => $name, 'bank_name' => 'Budget S Bank Sandbox', 'status' => 'active'],
        );
    }

    private function record(SandboxAccount $account, array $data, string $idempotencyKey): SandboxTransaction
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
                'fee' => $data['fee'] ?? '0.00',
                'balance_after' => $data['balance_after'],
                'status' => 'completed',
                'counterparty_account_id' => $data['counterparty_account_id'] ?? null,
                'counterparty_name' => $data['counterparty_name'] ?? null,
                'counterparty_account_number' => $data['counterparty_account_number'] ?? null,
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

    private function positive(string $amount, string $field): string
    {
        if (! is_numeric($amount)) {
            throw ValidationException::withMessages([$field => 'Enter a valid amount.']);
        }
        $normalised = bcadd($amount, '0', 2);
        if (bccomp($normalised, '0', 2) !== 1) {
            throw ValidationException::withMessages([$field => 'Amount must be greater than zero.']);
        }

        return $normalised;
    }

    private function assertMax(string $amount, string $max, string $field): void
    {
        if (bccomp($amount, $max, 2) === 1) {
            throw ValidationException::withMessages([$field => 'The sandbox limit for a single transaction is ₦'.number_format((float) $max, 2).'.']);
        }
    }

    /**
     * Enforce per-transaction, daily and monthly outbound limits at the service
     * layer. Limits are account configuration, not client-side copy.
     */
    private function assertWithinLimits(SandboxAccount $account, string $amount): void
    {
        if (bccomp($amount, (string) $account->per_transaction_limit, 2) === 1) {
            throw ValidationException::withMessages([
                'amount' => 'This exceeds the per-transaction limit of ₦'.number_format((float) $account->per_transaction_limit, 2).'.',
            ]);
        }

        $outboundTypes = ['withdrawal', 'transfer_out', 'savings_in', 'loan_repayment', 'bill_payment'];
        $today = (string) $account->transactions()
            ->whereIn('type', $outboundTypes)
            ->where('created_at', '>=', now()->startOfDay())
            ->sum('amount');
        if (bccomp(bcadd($today, $amount, 2), (string) $account->daily_out_limit, 2) === 1) {
            throw ValidationException::withMessages([
                'amount' => 'This exceeds the remaining daily limit of ₦'.number_format((float) bcsub((string) $account->daily_out_limit, $today, 2), 2).'.',
            ]);
        }

        $month = (string) $account->transactions()
            ->whereIn('type', $outboundTypes)
            ->where('created_at', '>=', now()->startOfMonth())
            ->sum('amount');
        if (bccomp(bcadd($month, $amount, 2), (string) $account->monthly_out_limit, 2) === 1) {
            throw ValidationException::withMessages([
                'amount' => 'This exceeds the remaining monthly limit of ₦'.number_format((float) bcsub((string) $account->monthly_out_limit, $month, 2), 2).'.',
            ]);
        }
    }

    private function assertFunds(SandboxAccount $account, string $amount): void
    {
        if (bccomp((string) $account->available_balance, $amount, 2) === -1) {
            throw ValidationException::withMessages(['amount' => 'Insufficient sandbox balance. Add test funds first.']);
        }
    }
}
