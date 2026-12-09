<?php

namespace App\Http\Controllers;

use App\Models\BillPayment;
use App\Services\BillsService;
use App\Services\TransactionPinService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BillPaymentController extends Controller
{
    public function __construct(
        private readonly BillsService $bills,
        private readonly TransactionPinService $pins,
    ) {}

    public function catalog(): JsonResponse
    {
        return response()->json([
            'data' => $this->bills->catalog(),
            'meta' => [
                'sandbox' => true,
                'disclosure' => 'Sandbox bill payments only. No real biller is credited and no live provider API is called.',
            ],
        ]);
    }

    public function validateIdentifier(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'provider_code' => ['required', 'string', 'max:80'],
            'identifier' => ['required', 'string', 'max:120'],
            'meter_type' => ['nullable', 'in:prepaid,postpaid'],
        ]);

        return response()->json(['data' => $this->bills->validateIdentifier($customer, $data)]);
    }

    public function pay(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'provider_code' => ['required', 'string', 'max:80'],
            'identifier' => ['required', 'string', 'max:120'],
            'meter_type' => ['nullable', 'in:prepaid,postpaid'],
            'plan_code' => ['nullable', 'string', 'max:80'],
            'amount' => ['nullable', 'numeric', 'gt:0', 'max:1000000'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->bills->pay($customer, $data);
        $payment = $result['payment'];

        return response()->json([
            'message' => $result['was_existing']
                ? 'This bill payment was already recorded.'
                : 'Bill payment completed from your sandbox wallet.',
            'data' => [
                'payment' => $this->bills->present($payment),
                'transaction' => $payment->transaction
                    ? [
                        'id' => $payment->transaction->id,
                        'reference' => $payment->transaction->reference,
                        'balance_after' => $payment->transaction->balance_after,
                    ]
                    : null,
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function index(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json(['data' => $this->bills->history($customer)]);
    }

    public function show(Request $request, BillPayment $payment): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json(['data' => $this->bills->receipt($customer, $payment)]);
    }
}
