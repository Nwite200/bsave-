<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\LoanSchedule;
use App\Models\PaymentRecord;
use App\Models\SecurityDeposit;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminDashboardController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $from = $request->filled('date_from') ? CarbonImmutable::parse($request->date('date_from'))->startOfDay() : null;
        $to = $request->filled('date_to') ? CarbonImmutable::parse($request->date('date_to'))->endOfDay() : null;
        $branchId = $request->integer('branch_id') ?: null;
        $type = $request->string('loan_type')->toString();

        $customerQuery = \App\Models\Customer::query();
        if ($branchId) {
            $customerQuery->where('branch_id', $branchId);
        }
        if ($from) {
            $customerQuery->where('created_at', '>=', $from);
        }
        if ($to) {
            $customerQuery->where('created_at', '<=', $to);
        }

        $applicationQuery = LoanApplication::query()->when($branchId, fn ($q) => $q->whereHas('customer', fn ($c) => $c->where('branch_id', $branchId)))
            ->when($from, fn ($q) => $q->where('created_at', '>=', $from))
            ->when($to, fn ($q) => $q->where('created_at', '<=', $to))
            ->when($type, fn ($q) => $q->where('category', $type));

        $loanQuery = Loan::query()->when($branchId, fn ($q) => $q->whereHas('customer', fn ($c) => $c->where('branch_id', $branchId)))
            ->when($from, fn ($q) => $q->where('created_at', '>=', $from))
            ->when($to, fn ($q) => $q->where('created_at', '<=', $to));

        $paymentQuery = PaymentRecord::query()->where('status', 'confirmed')
            ->when($from, fn ($q) => $q->where('paid_at', '>=', $from))
            ->when($to, fn ($q) => $q->where('paid_at', '<=', $to));

        $approvedStatuses = ['approved', 'awaiting_acceptance', 'awaiting_disbursement', 'active'];

        $trend = [];
        for ($i = 5; $i >= 0; $i--) {
            $month = CarbonImmutable::now()->subMonthsNoOverflow($i);
            $trend[] = [
                'month' => $month->format('M Y'),
                'applications' => (clone $applicationQuery)->whereYear('created_at', $month->year)->whereMonth('created_at', $month->month)->count(),
                'disbursed' => (float) (clone $loanQuery)->whereYear('disbursed_at', $month->year)->whereMonth('disbursed_at', $month->month)->sum('amount_disbursed'),
                'repayments' => (float) (clone $paymentQuery)->whereYear('paid_at', $month->year)->whereMonth('paid_at', $month->month)->sum('amount'),
            ];
        }

        $dueToDate = LoanSchedule::query()
            ->whereDate('due_date', '<=', today())
            ->when($from, fn ($q) => $q->whereDate('due_date', '>=', $from))
            ->sum('total_due');
        $collectedToDate = LoanSchedule::query()
            ->whereDate('due_date', '<=', today())
            ->when($from, fn ($q) => $q->whereDate('due_date', '>=', $from))
            ->sum('amount_paid');

        return response()->json([
            'cards' => [
                'total_customers' => (clone $customerQuery)->count(),
                'new_customers' => (clone $customerQuery)->whereMonth('created_at', now()->month)->whereYear('created_at', now()->year)->count(),
                'pending_applications' => (clone $applicationQuery)->whereIn('status', ['submitted', 'pending_kyc', 'under_review', 'info_required'])->count(),
                'approved_applications' => (clone $applicationQuery)->whereIn('status', $approvedStatuses)->count(),
                'rejected_applications' => (clone $applicationQuery)->where('status', 'rejected')->count(),
                'active_loans' => (clone $loanQuery)->whereIn('status', Loan::ACTIVE_STATUSES)->count(),
                'total_principal_disbursed' => (float) (clone $loanQuery)->sum('amount_disbursed'),
                'total_outstanding' => (float) (clone $loanQuery)->whereIn('status', Loan::ACTIVE_STATUSES)->sum('outstanding_balance'),
                'total_repayments' => (float) (clone $paymentQuery)->sum('amount'),
                'overdue_loans' => (clone $loanQuery)->where('status', 'overdue')->count(),
                'upcoming_repayments' => LoanSchedule::whereBetween('due_date', [today(), today()->addDays(7)])
                    ->whereIn('status', ['pending', 'partial', 'overdue'])->count(),
                'security_deposits_held' => (float) SecurityDeposit::whereIn('status', ['held', 'refund_pending'])->sum('amount_collected'),
                'collection_rate' => $dueToDate > 0 ? round(($collectedToDate / $dueToDate) * 100, 1) : 0.0,
                'test_loans' => (clone $loanQuery)->where('is_test', true)->count(),
            ],
            'trend' => $trend,
            'recent_applications' => (clone $applicationQuery)->with('customer:id,first_name,last_name,reference,kyc_status')->latest()->limit(6)->get(),
            'recent_loans' => (clone $loanQuery)->with('customer:id,first_name,last_name,reference')->latest()->limit(6)->get(),
            'recent_payments' => (clone $paymentQuery)->with('customer:id,first_name,last_name,reference', 'loan:id,reference')->latest('paid_at')->limit(6)->get(),
            'queues' => [
                'kyc_review' => \App\Models\Customer::where('kyc_status', 'pending')->count(),
                'overdue' => LoanSchedule::where('status', 'overdue')->distinct('loan_id')->count('loan_id'),
                'applications' => (clone $applicationQuery)->where('status', 'submitted')->count(),
            ],
            'environment' => [
                'simulation_mode' => ! app(\App\Services\RegulatoryGate::class)->liveLendingEnabled(),
                'regulatory_status' => app(\App\Services\RegulatoryGate::class)->status(),
                'note' => 'Financial values are calculated from database records. Simulation loans are included and labelled.',
            ],
        ]);
    }

    public function search(Request $request): JsonResponse
    {
        $term = trim($request->string('q')->toString());
        if (strlen($term) < 2) {
            return response()->json(['data' => []]);
        }

        $customers = \App\Models\Customer::where(function ($q) use ($term) {
            $q->where('reference', 'ilike', "%{$term}%")
                ->orWhere('first_name', 'ilike', "%{$term}%")
                ->orWhere('last_name', 'ilike', "%{$term}%")
                ->orWhere('phone', 'ilike', "%{$term}%")
                ->orWhere('email', 'ilike', "%{$term}%");
        })->limit(5)->get(['id', 'reference', 'first_name', 'last_name', 'kyc_status']);

        $loans = Loan::where('reference', 'ilike', "%{$term}%")->limit(5)->get(['id', 'reference', 'status', 'customer_id']);
        $applications = LoanApplication::where('reference', 'ilike', "%{$term}%")->limit(5)->get(['id', 'reference', 'status', 'customer_id']);

        return response()->json(['data' => compact('customers', 'loans', 'applications')]);
    }
}
