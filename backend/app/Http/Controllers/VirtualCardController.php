<?php

namespace App\Http\Controllers;

use App\Models\VirtualCard;
use App\Services\TransactionPinService;
use App\Services\VirtualCardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class VirtualCardController extends Controller
{
    public function __construct(
        private readonly VirtualCardService $cards,
        private readonly TransactionPinService $pins,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json([
            'data' => $customer->virtualCards()->latest()->get()
                ->map(fn (VirtualCard $card) => $this->cards->present($card))->all(),
            'meta' => ['sandbox' => true, 'max_active' => 3],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'name_on_card' => ['nullable', 'string', 'max:26'],
            'brand' => ['nullable', 'in:visa,mastercard'],
            'design' => ['nullable', 'in:emerald,gold,ink'],
            'spend_limit' => ['nullable', 'numeric', 'min:1000', 'max:1000000'],
        ]);

        $card = $this->cards->create($customer, $data);

        return response()->json([
            'message' => 'Virtual card created.',
            'data' => $this->cards->present($card),
        ], Response::HTTP_CREATED);
    }

    public function details(Request $request, VirtualCard $card): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $card->customer_id === $customer->id, 404);

        $data = $request->validate([
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);
        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        return response()->json(['data' => $this->cards->details($card)])
            ->header('Cache-Control', 'no-store, max-age=0');
    }

    public function update(Request $request, VirtualCard $card): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $card->customer_id === $customer->id, 404);

        $data = $request->validate([
            'status' => ['nullable', 'in:active,frozen'],
            'spend_limit' => ['nullable', 'numeric', 'min:1000', 'max:1000000'],
        ]);

        return response()->json([
            'message' => 'Virtual card updated.',
            'data' => $this->cards->present($this->cards->update($card, $data)),
        ]);
    }

    public function destroy(Request $request, VirtualCard $card): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer && $card->customer_id === $customer->id, 404);

        $data = $request->validate([
            'transaction_pin' => ['nullable', 'digits:4'],
        ]);
        $this->pins->verify($request->user(), $data['transaction_pin'] ?? null);

        return response()->json([
            'message' => 'Virtual card terminated.',
            'data' => $this->cards->present($this->cards->terminate($card)),
        ]);
    }
}
