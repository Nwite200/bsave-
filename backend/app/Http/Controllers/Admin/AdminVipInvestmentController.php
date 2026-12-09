<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\VipInvestment;
use App\Services\VipInvestmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminVipInvestmentController extends Controller
{
    public function __construct(private readonly VipInvestmentService $investments) {}

    public function index(Request $request): JsonResponse
    {
        $this->investments->assertEnabled();

        $status = $request->query('status');
        $query = VipInvestment::with(['customer', 'payouts'])->latest();

        if (in_array($status, ['active', 'completed'], true)) {
            $query->where('status', $status);
        }

        $plans = $query->limit(200)->get();
        $active = VipInvestment::where('status', 'active');

        return response()->json([
            'terms' => $this->investments->terms(),
            'summary' => [
                'active_plans' => (clone $active)->count(),
                'principal_held' => bcadd((string) (clone $active)->sum('principal'), '0', 2),
                'monthly_liability' => bcadd((string) (clone $active)->sum('monthly_payout'), '0', 2),
                'total_paid' => bcadd((string) VipInvestment::query()->sum('total_paid'), '0', 2),
                'due_plans' => (clone $active)->whereNotNull('next_payout_at')->where('next_payout_at', '<=', now())->count(),
                'completed_plans' => VipInvestment::where('status', 'completed')->count(),
            ],
            'data' => $plans->map(fn (VipInvestment $plan) => $this->investments->present($plan, false)),
        ]);
    }

    public function runPayouts(): JsonResponse
    {
        $result = $this->investments->processDue();

        return response()->json([
            'message' => $result['payouts'] > 0
                ? "Processed {$result['payouts']} VIP payout(s)."
                : 'No VIP payouts are due.',
            'data' => $result,
        ]);
    }

    public function advance(VipInvestment $investment): JsonResponse
    {
        $payout = $this->investments->advance($investment);

        return response()->json([
            'message' => $payout
                ? 'Simulated the next monthly payout.'
                : 'This plan has no further payouts.',
            'data' => $this->investments->present($investment->fresh('payouts')),
        ]);
    }
}
