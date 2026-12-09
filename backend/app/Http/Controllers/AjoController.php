<?php

namespace App\Http\Controllers;

use App\Models\AjoGroup;
use App\Services\AjoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AjoController extends Controller
{
    public function __construct(private readonly AjoService $ajo) {}

    public function index(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json(['data' => $this->ajo->forCustomer($customer)]);
    }

    public function store(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'contribution_amount' => ['required', 'numeric', 'min:1000', 'max:1000000'],
            'frequency' => ['required', 'in:weekly,monthly'],
            'member_limit' => ['required', 'integer', 'in:5,10,20,30'],
            'start_date' => ['required', 'date'],
            'members' => ['required', 'array', 'min:1', 'max:29'],
            'members.*.name' => ['required', 'string', 'max:80'],
            'members.*.phone' => ['required', 'string', 'max:30'],
            'members.*.email' => ['nullable', 'email', 'max:120'],
            'payout_order' => ['nullable', 'array'],
        ]);

        $group = $this->ajo->create($customer, $data);

        return response()->json(['message' => 'Ajo group submitted for admin approval.', 'data' => $this->ajo->present($group)], 201);
    }
}
