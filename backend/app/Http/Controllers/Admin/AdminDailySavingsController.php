<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\DailyRemittance;
use App\Models\User;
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
            'collection_date' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:200'],
            'idempotency_key' => ['required', 'string', 'min:8', 'max:120'],
        ]);

        $customer = Customer::where('reference', $data['customer_reference'])->orWhere('phone', $data['customer_reference'])->first();
        if (! $customer) {
            throw ValidationException::withMessages(['customer_reference' => 'No customer matches that reference or phone.']);
        }

        $result = $this->daily->credit($customer, (string) $data['amount'], $request->user(), $data['idempotency_key'], $data['note'] ?? null, $data['collection_date'] ?? null);

        return response()->json([
            'message' => $result['was_existing'] ? 'This credit was already recorded.' : 'Daily savings credited.',
            'data' => [
                'transaction' => $this->daily->presentTransaction($result['transaction']),
                'account' => $this->daily->presentAccount($result['account']),
                'customer' => ['name' => $customer->full_name, 'reference' => $customer->reference],
            ],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function assign(Request $request): JsonResponse
    {
        $data = $request->validate(['officer_id' => ['required', 'exists:users,id'], 'customer_reference' => ['required', 'string']]);
        $customer = Customer::where('reference', $data['customer_reference'])->firstOrFail();
        $officer = User::findOrFail($data['officer_id']);
        $this->daily->assign($officer, $customer, $request->user());

        return response()->json(['message' => 'Customer assigned to officer.']);
    }

    public function officers(): JsonResponse
    {
        return response()->json(['data' => User::whereHas('role', fn ($q) => $q->whereIn('slug', ['collections_officer', 'field_officer', 'admin', 'super_admin']))->get(['id', 'name', 'email'])]);
    }

    public function officerCustomers(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->daily->assignedCustomers($request->user())]);
    }

    public function officerSummary(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->daily->officerCashSummary($request->user(), $request->query('date'))]);
    }

    public function remittances(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->daily->remittances($request->user()->roleSlug() === 'collections_officer' ? $request->user() : null)]);
    }

    public function submitRemittance(Request $request): JsonResponse
    {
        $data = $request->validate(['business_date' => ['required', 'date'], 'declared_amount' => ['required', 'numeric', 'gt:0'], 'notes' => ['nullable', 'string', 'max:300']]);
        $remittance = $this->daily->submitRemittance($request->user(), $data['business_date'], (string) $data['declared_amount'], $data['notes'] ?? null);

        return response()->json(['message' => 'Remittance submitted. Awaiting cashier verification.', 'data' => $remittance], 201);
    }

    public function verifyRemittance(Request $request, DailyRemittance $remittance): JsonResponse
    {
        $data = $request->validate(['verified_amount' => ['required', 'numeric', 'min:0'], 'notes' => ['nullable', 'string', 'max:300']]);
        $updated = $this->daily->verifyRemittance($remittance, $request->user(), (string) $data['verified_amount'], $data['notes'] ?? null);

        return response()->json(['message' => $updated->status === 'verified' ? 'Cash verified and reconciled.' : 'Discrepancy recorded and escalated.', 'data' => $updated]);
    }
}
