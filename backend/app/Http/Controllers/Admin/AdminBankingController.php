<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\SandboxAccount;
use App\Models\SandboxTransaction;
use App\Services\BankLedgerService;
use Illuminate\Http\JsonResponse;

class AdminBankingController extends Controller
{
    public function __construct(private readonly BankLedgerService $ledger) {}

    public function accounts(): JsonResponse
    {
        $accounts = SandboxAccount::with('customer.user')
            ->orderByDesc('ledger_balance')
            ->get()
            ->map(fn (SandboxAccount $account) => [
                'id' => $account->id,
                'account_number' => $account->account_number,
                'account_name' => $account->account_name,
                'customer_reference' => $account->customer?->reference,
                'customer_name' => $account->customer?->full_name,
                'ledger_balance' => $account->ledger_balance,
                'available_balance' => $account->available_balance,
                'status' => $account->status,
                'tier' => $account->tier,
                'per_transaction_limit' => $account->per_transaction_limit,
                'daily_out_limit' => $account->daily_out_limit,
                'monthly_out_limit' => $account->monthly_out_limit,
            ]);

        return response()->json(['data' => $accounts]);
    }

    public function transactions(): JsonResponse
    {
        $transactions = SandboxTransaction::with('account')
            ->orderByDesc('created_at')
            ->limit(100)
            ->get()
            ->map(fn (SandboxTransaction $transaction) => [
                'id' => $transaction->id,
                'reference' => $transaction->reference,
                'account_number' => $transaction->account?->account_number,
                'type' => $transaction->type,
                'direction' => $transaction->direction,
                'amount' => $transaction->amount,
                'status' => $transaction->status,
                'counterparty_name' => $transaction->counterparty_name,
                'narration' => $transaction->narration,
                'created_at' => $transaction->created_at?->toIso8601String(),
            ]);

        return response()->json(['data' => $transactions]);
    }

    public function trialBalance(): JsonResponse
    {
        return response()->json(['data' => $this->ledger->trialBalance()]);
    }
}
