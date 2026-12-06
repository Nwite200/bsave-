<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Loan;
use App\Models\LoanSchedule;
use App\Models\PaymentRecord;
use App\Models\SecurityDeposit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminCollectionsController extends Controller
{
    public function payments(Request $request): JsonResponse
    {
        $query = PaymentRecord::query()->with(['customer:id,reference,first_name,last_name', 'loan:id,reference,status', 'confirmer:id,name']);

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('paid_at', '>=', $request->date('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('paid_at', '<=', $request->date('date_to'));
        }
        if ($search = trim($request->string('search')->toString())) {
            $query->where(fn ($q) => $q->where('reference', 'ilike', "%{$search}%")
                ->orWhere('receipt_number', 'ilike', "%{$search}%")
                ->orWhereHas('customer', fn ($c) => $c->where('first_name', 'ilike', "%{$search}%")
                    ->orWhere('last_name', 'ilike', "%{$search}%")
                    ->orWhere('reference', 'ilike', "%{$search}%")));
        }

        return response()->json([
            'payments' => $query->latest('paid_at')->paginate($request->integer('per_page', 20))->withQueryString(),
            'summary' => [
                'confirmed_today' => (float) PaymentRecord::where('status', 'confirmed')->whereDate('paid_at', today())->sum('amount'),
                'confirmed_month' => (float) PaymentRecord::where('status', 'confirmed')->whereMonth('paid_at', now()->month)->whereYear('paid_at', now()->year)->sum('amount'),
                'pending' => PaymentRecord::where('status', 'pending')->count(),
                'reversed' => PaymentRecord::where('status', 'reversed')->count(),
            ],
        ]);
    }

    public function overdue(Request $request): JsonResponse
    {
        $query = LoanSchedule::query()->with(['loan.customer:id,reference,first_name,last_name,phone', 'loan:id,reference,status,outstanding_balance'])
            ->where('status', 'overdue')
            ->orderBy('due_date');

        return response()->json([
            'schedules' => $query->paginate($request->integer('per_page', 20))->withQueryString(),
            'summary' => [
                'overdue_instalments' => LoanSchedule::where('status', 'overdue')->count(),
                'overdue_loans' => LoanSchedule::where('status', 'overdue')->distinct('loan_id')->count('loan_id'),
                'overdue_value' => (float) LoanSchedule::where('status', 'overdue')->selectRaw('SUM(total_due - amount_paid) as v')->value('v'),
                'average_days_late' => (int) round(LoanSchedule::where('status', 'overdue')->get()->avg(fn ($s) => $s->due_date->diffInDays(today())) ?? 0),
            ],
        ]);
    }

    public function upcoming(Request $request): JsonResponse
    {
        $days = max(1, min(60, $request->integer('days', 7)));

        return response()->json([
            'data' => LoanSchedule::with(['loan.customer:id,reference,first_name,last_name,phone', 'loan:id,reference,status'])
                ->whereIn('status', ['pending', 'partial', 'overdue'])
                ->whereBetween('due_date', [today(), today()->addDays($days)])
                ->orderBy('due_date')->get(),
            'window_days' => $days,
        ]);
    }

    public function collections(Request $request): JsonResponse
    {
        $from = $request->date('date_from') ?? today()->startOfMonth();
        $to = $request->date('date_to') ?? today()->endOfMonth();

        $schedules = LoanSchedule::with(['loan.customer:id,reference,first_name,last_name,phone', 'loan:id,reference'])
            ->whereDate('due_date', '>=', $from)->whereDate('due_date', '<=', $to)->get();

        return response()->json([
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'summary' => [
                'due' => (float) $schedules->sum('total_due'),
                'collected' => (float) $schedules->sum('amount_paid'),
                'collection_rate' => $schedules->sum('total_due') > 0
                    ? round(($schedules->sum('amount_paid') / $schedules->sum('total_due')) * 100, 1)
                    : 0,
                'paid_instalments' => $schedules->where('status', 'paid')->count(),
                'overdue_instalments' => $schedules->where('status', 'overdue')->count(),
            ],
            'by_status' => $schedules->groupBy('status')->map(fn ($group) => ['count' => $group->count(), 'amount' => (float) $group->sum('total_due')]),
        ]);
    }

    public function deposits(Request $request): JsonResponse
    {
        $query = SecurityDeposit::with(['customer:id,reference,first_name,last_name', 'loan:id,reference,status']);
        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        return response()->json([
            'deposits' => $query->latest()->paginate($request->integer('per_page', 20))->withQueryString(),
            'summary' => [
                'held' => (float) SecurityDeposit::whereIn('status', ['held', 'refund_pending'])->sum('amount_collected'),
                'pending' => (float) SecurityDeposit::where('status', 'pending')->sum('amount_required'),
                'refunded' => (float) SecurityDeposit::where('status', 'refunded')->sum('amount_collected'),
            ],
        ]);
    }

    public function insurance(Request $request): JsonResponse
    {
        return response()->json([
            'data' => \App\Models\InsuranceRecord::with(['customer:id,reference,first_name,last_name', 'loan:id,reference'])
                ->latest()->paginate($request->integer('per_page', 20))->withQueryString(),
            'summary' => [
                'active_policies' => \App\Models\InsuranceRecord::where('status', 'active')->count(),
                'premiums' => (float) \App\Models\InsuranceRecord::sum('premium_amount'),
                'cover' => (float) \App\Models\InsuranceRecord::sum('cover_amount'),
            ],
        ]);
    }
}
