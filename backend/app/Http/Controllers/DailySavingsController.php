<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use App\Services\DailySavingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DailySavingsController extends Controller
{
    public function __construct(private readonly DailySavingsService $daily) {}

    public function summary(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json(['data' => $this->daily->summary($customer)]);
    }
}
