<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Services\DailySavingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AdminDailySavingsController extends Controller
{
    public function __construct(private readonly DailySavingsService $daily) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $this->daily->recentCredits(60),
            'customers' => Customer::query()
                ->when($request->query('search'), function ($query, $search) {
                    $query->where(fn ($q) => $q->where('reference', 'like', "%{$search}%")
                        ->orWhere('first_name', 'like', "%{$search}%")
                        ->orWhere('last_name', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%"));
                })
                ->limit(20)->get(['id', 'reference', 'first_name', 'last_name', 'phone']),
        ]);
    }

    public function credit(Request $request): JsonResponse
    {
        $data = $request->validate([
            'customer_reference' => ['required', 'string', 'max:40'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:500000'],
            'note' => ['nullable', 'string', 'max:200'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
        ]);

        $customer = Customer::where('reference', $data['customer_reference'])->orWhere('phone', $data['customer_reference'])->first();
        if (! $customer) {
            throw ValidationException::withMessages(['customer_reference' => 'No customer matches that reference or phone.']);
        }

        $result = $this->daily->credit($customer, (string) $data['amount'], $request->user(), $data['idempotency_key'], $data['note'] ?? null);

        return response()->json([
            'message' => $result['was_existing'] ? 'This credit was already recorded.' : 'Daily savings credited.',
            'data' => [
                'transaction' => $this->daily->presentTransaction($result['transaction']),
                'account' => $this->daily->presentAccount($result['account']),
                'customer' => ['name' => $customer->full_name, 'reference' => $customer->reference],
            ],
        ], $result['was_existing'] ? 200 : 201);
    }
}
