<?php

namespace App\Http\Controllers;

use App\Models\VipInvestment;
use App\Services\TransactionPinService;
use App\Services\VipInvestmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class VipInvestmentController extends Controller
{
    public function __construct(
        private readonly VipInvestmentService $investments,
        private readonly TransactionPinService $pins,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);
        $this->investments->assertEnabled();

        $plans = $customer->vipInvestments()
            ->with('payouts')
            ->limit(50)
            ->get()
            ->map(fn (VipInvestment $plan) => $this->investments->present($plan));

        return response()->json([
            'terms' => $this->investments->terms(),
            'summary' => $this->investments->summary($customer),
            'data' => $plans,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);

        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        $result = $this->investments->invest($customer, (string) $data['amount'], $data['idempotency_key']);

        return response()->json([
            'message' => $result['was_existing'] ? 'This VIP Investment was already recorded.' : 'VIP Investment started.',
            'data' => $this->investments->present($result['investment']),
            'summary' => $this->investments->summary($customer),
            'terms' => $this->investments->terms(),
        ], $result['was_existing'] ? 200 : 201);
    }

    public function show(Request $request, VipInvestment $investment): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $investment->customer_id === $customer->id, 404);
        $this->investments->assertEnabled();

        return response()->json(['data' => $this->investments->present($investment->load('payouts'))]);
    }
}
