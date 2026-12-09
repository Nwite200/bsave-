<?php

namespace App\Http\Controllers;

use App\Models\Loan;
use App\Models\SandboxBeneficiary;
use App\Models\SavingsGoal;
use App\Services\SandboxBankingService;
use App\Services\TransactionPinService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SandboxBankingController extends Controller
{
    public function __construct(
        private readonly SandboxBankingService $banking,
        private readonly TransactionPinService $pins,
    ) {}

    public function pinStatus(Request $request): JsonResponse
    {
        return response()->json(['data' => ['set' => $this->pins->isSet($request->user())]]);
    }

    public function setPin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'pin' => ['required', 'digits:4', 'confirmed'],
        ]);

        $this->pins->set($request->user(), $data['current_password'], $data['pin']);

        return response()->json(['message' => 'Transaction PIN set.']);
    }

    public function banks(): JsonResponse
    {
        return response()->json(['data' => $this->banking->banks()]);
    }

    public function resolveBank(Request $request): JsonResponse
    {
        $data = $request->validate([
            'bank_code' => ['required', 'string', 'max:20'],
            'account_number' => ['required', 'digits:10'],
        ]);

        return response()->json(['data' => $this->banking->resolveBankAccount($data['bank_code'], $data['account_number'])]);
    }

    public function bankTransfer(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'bank_code' => ['required', 'string', 'max:20'],
            'account_number' => ['required', 'digits:10'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'narration' => ['nullable', 'string', 'max:200'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->banking->externalTransfer($customer, $data['bank_code'], $data['account_number'], (string) $data['amount'], $data['idempotency_key'], $data['narration'] ?? null);

        return response()->json([
            'message' => $result['was_existing'] ? 'This bank transfer was already recorded.' : 'Bank transfer completed.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'bank' => $result['bank'],
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function dashboard(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $summary = $this->banking->summary($customer);
        $summary['goals'] = $customer->savingsGoals()
            ->whereIn('status', ['active', 'paused'])
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (SavingsGoal $goal) => [
                'id' => $goal->id,
                'reference' => $goal->reference,
                'name' => $goal->name,
                'target_amount' => $goal->target_amount,
                'sandbox_balance' => $goal->sandbox_balance,
            ])->all();
        $summary['loans'] = $customer->activeLoans()
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (Loan $loan) => [
                'id' => $loan->id,
                'reference' => $loan->reference,
                'outstanding_balance' => $loan->outstanding_balance,
                'monthly_instalment' => $loan->monthly_instalment,
                'status' => $loan->status,
            ])->all();
        $summary['beneficiaries'] = $customer->sandboxBeneficiaries()->limit(10)->get()
            ->map(fn (SandboxBeneficiary $b) => [
                'id' => $b->id,
                'name' => $b->name,
                'account_number' => $b->account_number,
                'bank_name' => $b->bank_name,
            ])->all();

        return response()->json(['data' => $summary]);
    }

    public function transactions(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);
        $account = $this->banking->accountFor($customer);

        $data = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:5', 'max:50'],
            'type' => ['nullable', 'string', 'max:30'],
            'direction' => ['nullable', 'in:credit,debit'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'search' => ['nullable', 'string', 'max:80'],
        ]);

        $query = $account->transactions();
        if (! empty($data['type'])) $query->where('type', $data['type']);
        if (! empty($data['direction'])) $query->where('direction', $data['direction']);
        if (! empty($data['from'])) $query->where('created_at', '>=', \Carbon\CarbonImmutable::parse($data['from'])->startOfDay());
        if (! empty($data['to'])) $query->where('created_at', '<=', \Carbon\CarbonImmutable::parse($data['to'])->endOfDay());
        if (! empty($data['search'])) {
            $search = $data['search'];
            $query->where(function ($q) use ($search) {
                $q->whereLike('narration', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('counterparty_name', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('counterparty_account_number', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('reference', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('type', "%{$search}%", caseSensitive: false);
            });
        }

        $moneyIn = bcadd((string) (clone $query)->where('direction', 'credit')->sum('amount'), '0', 2);
        $moneyOut = bcadd((string) (clone $query)->where('direction', 'debit')->sum('amount'), '0', 2);
        $count = (clone $query)->count();

        $transactions = $query->latest()->paginate((int) ($data['per_page'] ?? 20));

        return response()->json([
            'data' => collect($transactions->items())->map(fn ($transaction) => $this->banking->presentTransaction($transaction))->all(),
            'meta' => [
                'current_page' => $transactions->currentPage(),
                'last_page' => $transactions->lastPage(),
                'per_page' => $transactions->perPage(),
                'total' => $transactions->total(),
                'count' => $count,
            ],
            'totals' => [
                'money_in' => $moneyIn,
                'money_out' => $moneyOut,
                'net' => bcsub($moneyIn, $moneyOut, 2),
            ],
        ]);
    }

    public function deposit(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'narration' => ['nullable', 'string', 'max:200'],
        ]);

        $result = $this->banking->deposit($customer, (string) $data['amount'], $data['idempotency_key'], $data['narration'] ?? null);

        return response()->json([
            'message' => $result['was_existing'] ? 'This sandbox funding was already recorded.' : 'Sandbox funds added.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'account' => $this->banking->presentAccount($this->banking->accountFor($customer)),
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function withdraw(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'destination' => ['required', 'string', 'max:120'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'narration' => ['nullable', 'string', 'max:200'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->banking->withdraw(
            $customer,
            (string) $data['amount'],
            $data['idempotency_key'],
            $data['destination'],
            $data['narration'] ?? null,
        );

        return response()->json([
            'message' => $result['was_existing'] ? 'This sandbox withdrawal was already recorded.' : 'Sandbox withdrawal completed.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'account' => $this->banking->presentAccount($this->banking->accountFor($customer)),
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function transfer(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'account_number' => ['required', 'string', 'max:24'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'narration' => ['nullable', 'string', 'max:200'],
            'save_beneficiary' => ['sometimes', 'boolean'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->banking->transfer(
            $customer,
            $data['account_number'],
            (string) $data['amount'],
            $data['idempotency_key'],
            $data['narration'] ?? null,
        );

        if (($data['save_beneficiary'] ?? false) && ! $result['was_existing']) {
            $this->banking->saveBeneficiary(
                $customer,
                (string) ($result['transaction']->counterparty_name ?? 'Sandbox recipient'),
                $data['account_number'],
            );
        }

        return response()->json([
            'message' => $result['was_existing'] ? 'This sandbox transfer was already recorded.' : 'Sandbox transfer completed.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'account' => $this->banking->presentAccount($this->banking->accountFor($customer)),
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function lookup(Request $request): JsonResponse
    {
        $data = $request->validate([
            'account_number' => ['required', 'string', 'max:24'],
        ]);

        $account = $this->banking->lookup($data['account_number']);
        if (! $account) {
            return response()->json(['message' => 'No sandbox account matches that account number.'], 404);
        }

        return response()->json(['data' => $account]);
    }

    public function beneficiaries(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json([
            'data' => $customer->sandboxBeneficiaries()->get()->map(fn (SandboxBeneficiary $b) => [
                'id' => $b->id,
                'name' => $b->name,
                'account_number' => $b->account_number,
                'bank_name' => $b->bank_name,
            ]),
        ]);
    }

    public function storeBeneficiary(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'account_number' => ['required', 'string', 'max:24'],
        ]);

        $beneficiary = $this->banking->saveBeneficiary($customer, $data['name'], $data['account_number']);

        return response()->json([
            'message' => 'Beneficiary saved.',
            'data' => [
                'id' => $beneficiary->id,
                'name' => $beneficiary->name,
                'account_number' => $beneficiary->account_number,
                'bank_name' => $beneficiary->bank_name,
            ],
        ], 201);
    }

    public function destroyBeneficiary(Request $request, SandboxBeneficiary $beneficiary): JsonResponse
    {
        abort_unless($beneficiary->customer_id === $request->user()->customer?->id, 404);
        $beneficiary->delete();

        return response()->json(['message' => 'Beneficiary removed.']);
    }

    public function fundGoal(Request $request, SavingsGoal $goal): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $goal->customer_id === $customer->id, 404);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'narration' => ['nullable', 'string', 'max:200'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->banking->fundGoal($customer, $goal, (string) $data['amount'], $data['idempotency_key'], $data['narration'] ?? null);

        return response()->json([
            'message' => $result['was_existing'] ? 'This sandbox savings funding was already recorded.' : 'Sandbox savings funded.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'goal' => [
                    'id' => $result['goal']->id,
                    'reference' => $result['goal']->reference,
                    'sandbox_balance' => $result['goal']->sandbox_balance,
                ],
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function withdrawGoal(Request $request, SavingsGoal $goal): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $goal->customer_id === $customer->id, 404);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'narration' => ['nullable', 'string', 'max:200'],
        ]);

        $result = $this->banking->withdrawGoal($customer, $goal, (string) $data['amount'], $data['idempotency_key'], $data['narration'] ?? null);

        return response()->json([
            'message' => $result['was_existing'] ? 'This sandbox savings withdrawal was already recorded.' : 'Sandbox savings returned to your account.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'goal' => [
                    'id' => $result['goal']->id,
                    'reference' => $result['goal']->reference,
                    'sandbox_balance' => $result['goal']->sandbox_balance,
                ],
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function statement(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ]);

        $from = $data['from'] ?? now()->startOfMonth()->toDateString();
        $to = $data['to'] ?? now()->toDateString();

        return response()->json(['data' => $this->banking->statement($customer, $from, $to)]);
    }

    public function statementDownload(Request $request): StreamedResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ]);

        $from = $data['from'] ?? now()->startOfMonth()->toDateString();
        $to = $data['to'] ?? now()->toDateString();
        $statement = $this->banking->statement($customer, $from, $to);

        return response()->streamDownload(function () use ($statement) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Budget Save — Sandbox account statement']);
            fputcsv($out, ['Account', $statement['account']['account_number']]);
            fputcsv($out, ['Period', $statement['from'].' to '.$statement['to']]);
            fputcsv($out, ['Opening balance', $statement['opening_balance']]);
            fputcsv($out, ['Closing balance', $statement['closing_balance']]);
            fputcsv($out, ['Total credits', $statement['total_credits']]);
            fputcsv($out, ['Total debits', $statement['total_debits']]);
            fputcsv($out, []);
            fputcsv($out, ['Date', 'Reference', 'Type', 'Direction', 'Amount', 'Fee', 'Balance after', 'Counterparty', 'Narration']);
            foreach ($statement['transactions'] as $transaction) {
                fputcsv($out, [
                    $transaction['created_at'],
                    $transaction['reference'],
                    $transaction['type'],
                    $transaction['direction'],
                    $transaction['amount'],
                    $transaction['fee'],
                    $transaction['balance_after'],
                    $transaction['counterparty_name'] ?? '',
                    $transaction['narration'] ?? '',
                ]);
            }
            fclose($out);
        }, 'budget-s-bank-statement-'.$statement['from'].'-to-'.$statement['to'].'.csv', [
            'Content-Type' => 'text/csv',
        ]);
    }

    public function repayLoan(Request $request, Loan $loan): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $loan->customer_id === $customer->id, 404);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->banking->repayLoan($customer, $loan, (string) $data['amount'], $data['idempotency_key'], $request->user());

        return response()->json([
            'message' => $result['was_existing'] ? 'This sandbox loan repayment was already recorded.' : 'Loan repayment confirmed from your sandbox wallet.',
            'data' => [
                'transaction' => $this->banking->presentTransaction($result['transaction']),
                'payment' => $result['payment'] ? [
                    'id' => $result['payment']->id,
                    'reference' => $result['payment']->reference,
                    'amount' => $result['payment']->amount,
                    'receipt_number' => $result['payment']->receipt_number,
                ] : null,
                'loan' => [
                    'id' => $loan->fresh()->id,
                    'reference' => $loan->fresh()->reference,
                    'outstanding_balance' => $loan->fresh()->outstanding_balance,
                    'status' => $loan->fresh()->status,
                ],
            ],
        ], $result['was_existing'] ? 200 : 201);
    }
}
