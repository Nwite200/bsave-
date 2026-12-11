<?php

namespace App\Http\Controllers;

use App\Models\PayoutRequest;
use App\Services\Payout\PayoutProviderException;
use App\Services\Payout\PayoutService;
use App\Services\TransactionPinService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PayoutController extends Controller
{
    public function __construct(
        private readonly PayoutService $payouts,
        private readonly TransactionPinService $pins,
    ) {}

    public function config(): JsonResponse
    {
        return response()->json(['data' => $this->payouts->config()]);
    }

    public function banks(): JsonResponse
    {
        return response()->json(['data' => $this->payouts->banks()]);
    }

    public function nameEnquiry(Request $request): JsonResponse
    {
        $data = $request->validate([
            'bank_code' => ['required', 'string', 'max:10'],
            'account_number' => ['required', 'digits:10'],
        ]);

        try {
            $result = $this->payouts->nameEnquiry($data['bank_code'], $data['account_number']);
        } catch (PayoutProviderException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json(['data' => $result]);
    }

    public function index(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $payouts = $customer->payoutRequests()
            ->with('events')
            ->paginate(20)
            ->through(fn (PayoutRequest $payout) => $this->payouts->present($payout));

        return response()->json($payouts);
    }

    public function store(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'bank_code' => ['required', 'string', 'max:10'],
            'bank_name' => ['required', 'string', 'max:120'],
            'account_number' => ['required', 'digits:10'],
            'account_name' => ['required', 'string', 'max:150'],
            'narration' => ['nullable', 'string', 'max:200'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        try {
            $result = $this->payouts->create($customer, $request->user(), $data);
            $payout = $result['payout'];
        } catch (ValidationException $error) {
            throw $error;
        } catch (PayoutProviderException $error) {
            return response()->json(['message' => $error->getMessage()], $error->providerCode === 'PAYOUT_NOT_ENABLED' ? 423 : 422);
        }

        $message = match ($payout->status) {
            'successful' => 'Withdrawal completed.',
            'failed' => 'Withdrawal failed. Funds returned to your wallet.',
            'reversed' => 'Withdrawal reversed. Funds returned to your wallet.',
            default => 'Withdrawal submitted. The bank response is pending.',
        };

        return response()->json([
            'message' => $message,
            'data' => $this->payouts->present($payout->fresh(['events'])),
        ], $result['created'] ? 201 : 200);
    }

    public function show(Request $request, PayoutRequest $payout): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $payout->customer_id === $customer->id, 404);

        return response()->json(['data' => $this->payouts->present($payout->load('events'))]);
    }

    public function refresh(Request $request, PayoutRequest $payout): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $payout->customer_id === $customer->id, 404);

        if (! $payout->isFinal()) {
            try {
                $payout = $this->payouts->reconcile($payout);
            } catch (PayoutProviderException $error) {
                return response()->json(['message' => $error->getMessage()], 422);
            }
        }

        return response()->json([
            'message' => $payout->isFinal() ? 'Status updated.' : 'The bank has not returned a final status yet.',
            'data' => $this->payouts->present($payout->fresh(['events'])),
        ]);
    }
}
