<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PayoutRequest;
use App\Services\Payout\PayoutProviderException;
use App\Services\Payout\PayoutService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminPayoutController extends Controller
{
    public function __construct(private readonly PayoutService $payouts) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['nullable', 'in:pending,processing,successful,failed,unknown,reversed'],
            'search' => ['nullable', 'string', 'max:120'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'customer_id' => ['nullable', 'integer'],
        ]);

        $query = PayoutRequest::with(['customer', 'events'])->latest();

        if (! empty($data['status'])) {
            $query->where('status', $data['status']);
        }
        if (! empty($data['customer_id'])) {
            $query->where('customer_id', $data['customer_id']);
        }
        if (! empty($data['from'])) {
            $query->where('created_at', '>=', \Carbon\CarbonImmutable::parse($data['from'])->startOfDay());
        }
        if (! empty($data['to'])) {
            $query->where('created_at', '<=', \Carbon\CarbonImmutable::parse($data['to'])->endOfDay());
        }
        if (! empty($data['search'])) {
            $search = $data['search'];
            $query->where(function ($q) use ($search) {
                $q->whereLike('reference', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('provider_reference', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('account_number', "%{$search}%", caseSensitive: false)
                    ->orWhereLike('account_name', "%{$search}%", caseSensitive: false)
                    ->orWhereHas('customer', fn ($c) => $c->whereLike('reference', "%{$search}%", caseSensitive: false)
                        ->orWhereLike('first_name', "%{$search}%", caseSensitive: false)
                        ->orWhereLike('last_name', "%{$search}%", caseSensitive: false));
            });
        }

        $payouts = $query->paginate(50)->through(fn (PayoutRequest $payout) => $this->payouts->present($payout, true));

        $summary = [
            'total' => PayoutRequest::count(),
            'pending' => PayoutRequest::whereIn('status', ['pending', 'processing', 'unknown'])->count(),
            'successful' => PayoutRequest::where('status', 'successful')->count(),
            'failed' => PayoutRequest::where('status', 'failed')->count(),
            'reversed' => PayoutRequest::where('status', 'reversed')->count(),
            'total_value' => bcadd((string) PayoutRequest::where('status', 'successful')->sum('amount'), '0', 2),
        ];

        return response()->json([
            'config' => $this->payouts->config(),
            'summary' => $summary,
            'data' => $payouts,
        ]);
    }

    public function show(PayoutRequest $payout): JsonResponse
    {
        return response()->json(['data' => $this->payouts->present($payout->load(['events', 'customer']), true)]);
    }

    public function reconcile(PayoutRequest $payout): JsonResponse
    {
        try {
            $payout = $this->payouts->reconcile($payout);
        } catch (PayoutProviderException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json([
            'message' => $payout->isFinal() ? 'Status updated.' : 'The bank has not returned a final status yet.',
            'data' => $this->payouts->present($payout->fresh(['events', 'customer']), true),
        ]);
    }
}
