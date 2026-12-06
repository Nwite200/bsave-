<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\LoanSchedule;
use App\Models\PaymentRecord;
use App\Models\SecurityDeposit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AdminReportController extends Controller
{
    public function portfolio(Request $request): JsonResponse
    {
        $from = $request->date('date_from') ?? now()->subMonthsNoOverflow(11)->startOfMonth();
        $to = $request->date('date_to') ?? now()->endOfMonth();

        $loans = Loan::whereBetween('created_at', [$from, $to]);
        $byMonth = [];
        for ($i = 0; $i < 12; $i++) {
            $month = $from->copy()->addMonthsNoOverflow($i);
            if ($month->greaterThan($to)) {
                break;
            }
            $byMonth[] = [
                'month' => $month->format('M Y'),
                'loans' => (float) (clone $loans)->whereYear('created_at', $month->year)->whereMonth('created_at', $month->month)->sum('amount_disbursed'),
                'repayments' => (float) PaymentRecord::where('status', 'confirmed')->whereYear('paid_at', $month->year)->whereMonth('paid_at', $month->month)->sum('amount'),
                'applications' => LoanApplication::whereYear('created_at', $month->year)->whereMonth('created_at', $month->month)->count(),
            ];
        }

        return response()->json([
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'summary' => [
                'customers' => Customer::count(),
                'verified_customers' => Customer::where('kyc_status', 'verified')->count(),
                'applications' => (clone $loans)->count() ? LoanApplication::whereBetween('created_at', [$from, $to])->count() : LoanApplication::whereBetween('created_at', [$from, $to])->count(),
                'application_value' => (float) LoanApplication::whereBetween('created_at', [$from, $to])->sum('principal'),
                'disbursed' => (float) (clone $loans)->sum('amount_disbursed'),
                'outstanding' => (float) Loan::whereIn('status', Loan::ACTIVE_STATUSES)->sum('outstanding_balance'),
                'collected' => (float) PaymentRecord::where('status', 'confirmed')->whereBetween('paid_at', [$from, $to])->sum('amount'),
                'overdue_value' => (float) LoanSchedule::where('status', 'overdue')->sum('total_due'),
                'deposits_held' => (float) SecurityDeposit::whereIn('status', ['held', 'refund_pending'])->sum('amount_collected'),
                'interest_earned' => (float) \App\Models\RepaymentAllocation::where('component', 'interest')->whereHas('payment', fn ($q) => $q->where('status', 'confirmed'))->sum('amount'),
            ],
            'by_category' => Loan::selectRaw('applications.category, COUNT(*) as count, SUM(loans.principal) as principal')
                ->join('loan_applications as applications', 'applications.id', '=', 'loans.loan_application_id')
                ->groupBy('applications.category')->get(),
            'by_status' => Loan::selectRaw('status, COUNT(*) as count, SUM(outstanding_balance) as outstanding')->groupBy('status')->get(),
            'monthly' => $byMonth,
        ]);
    }

    public function collections(Request $request): JsonResponse
    {
        $from = $request->date('date_from') ?? now()->startOfMonth();
        $to = $request->date('date_to') ?? now()->endOfMonth();
        $schedules = LoanSchedule::whereBetween('due_date', [$from, $to])->get();

        return response()->json([
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'summary' => [
                'due' => (float) $schedules->sum('total_due'),
                'collected' => (float) $schedules->sum('amount_paid'),
                'collection_rate' => $schedules->sum('total_due') > 0 ? round(($schedules->sum('amount_paid') / $schedules->sum('total_due')) * 100, 1) : 0,
                'overdue' => (float) $schedules->where('status', 'overdue')->sum('total_due'),
                'payments_recorded' => PaymentRecord::where('status', 'confirmed')->whereBetween('paid_at', [$from, $to])->count(),
            ],
            'by_channel' => PaymentRecord::where('status', 'confirmed')->whereBetween('paid_at', [$from, $to])
                ->selectRaw('method, COUNT(*) as count, SUM(amount) as amount')->groupBy('method')->get(),
            'daily' => LoanSchedule::whereBetween('due_date', [$from, $to])
                ->selectRaw('due_date, SUM(total_due) as due, SUM(amount_paid) as collected')
                ->groupBy('due_date')->orderBy('due_date')->get(),
        ]);
    }

    public function trialBalance(): JsonResponse
    {
        $accounts = LedgerAccount::withSum('entries as debit_total', 'debit')
            ->withSum('entries as credit_total', 'credit')->orderBy('code')->get();
        $debit = $accounts->sum('debit_total');
        $credit = $accounts->sum('credit_total');

        return response()->json([
            'data' => $accounts,
            'summary' => [
                'total_debit' => (float) $debit,
                'total_credit' => (float) $credit,
                'difference' => (float) ($debit - $credit),
                'balanced' => bccomp(number_format((float) $debit, 2, '.', ''), number_format((float) $credit, 2, '.', ''), 2) === 0,
            ],
        ]);
    }

    public function export(Request $request, string $type): StreamedResponse
    {
        $allowed = ['loans', 'payments', 'customers', 'overdue', 'ledger'];
        abort_unless(in_array($type, $allowed, true), 404);

        return response()->streamDownload(function () use ($type) {
            $out = fopen('php://output', 'w');
            match ($type) {
                'loans' => $this->exportLoans($out),
                'payments' => $this->exportPayments($out),
                'customers' => $this->exportCustomers($out),
                'overdue' => $this->exportOverdue($out),
                'ledger' => $this->exportLedger($out),
            };
            fclose($out);
        }, "budget-s-{$type}-".now()->format('Ymd-His').'.csv', ['Content-Type' => 'text/csv']);
    }

    private function exportLoans($out): void
    {
        fputcsv($out, ['Reference', 'Customer', 'Principal', 'Total Repayment', 'Outstanding', 'Status', 'Disbursed At', 'Test Mode']);
        Loan::with('customer:id,reference,first_name,last_name')->chunk(500, function ($loans) use ($out) {
            foreach ($loans as $loan) {
                fputcsv($out, [$loan->reference, $loan->customer?->reference, $loan->principal, $loan->total_repayment, $loan->outstanding_balance, $loan->status, $loan->disbursed_at, $loan->is_test ? 'yes' : 'no']);
            }
        });
    }

    private function exportPayments($out): void
    {
        fputcsv($out, ['Receipt', 'Payment Reference', 'Customer', 'Loan', 'Amount', 'Method', 'Status', 'Paid At']);
        PaymentRecord::with(['customer:id,reference', 'loan:id,reference'])->chunk(500, function ($payments) use ($out) {
            foreach ($payments as $payment) {
                fputcsv($out, [$payment->receipt_number, $payment->reference, $payment->customer?->reference, $payment->loan?->reference, $payment->amount, $payment->method, $payment->status, $payment->paid_at]);
            }
        });
    }

    private function exportCustomers($out): void
    {
        fputcsv($out, ['Reference', 'Name', 'Phone', 'Email', 'KYC Status', 'Created At']);
        Customer::chunk(500, function ($customers) use ($out) {
            foreach ($customers as $customer) {
                fputcsv($out, [$customer->reference, $customer->full_name, $customer->phone, $customer->email, $customer->kyc_status, $customer->created_at]);
            }
        });
    }

    private function exportOverdue($out): void
    {
        fputcsv($out, ['Loan', 'Customer', 'Instalment', 'Due Date', 'Total Due', 'Amount Paid']);
        LoanSchedule::with(['loan.customer:id,reference,first_name,last_name', 'loan:id,reference'])->where('status', 'overdue')->chunk(500, function ($schedules) use ($out) {
            foreach ($schedules as $schedule) {
                fputcsv($out, [$schedule->loan?->reference, $schedule->loan?->customer?->reference, $schedule->installment_no, $schedule->due_date, $schedule->total_due, $schedule->amount_paid]);
            }
        });
    }

    private function exportLedger($out): void
    {
        fputcsv($out, ['Transaction Reference', 'Type', 'Description', 'Account', 'Debit', 'Credit', 'Posted At']);
        LedgerEntry::with(['transaction', 'account'])->chunk(500, function ($entries) use ($out) {
            foreach ($entries as $entry) {
                fputcsv($out, [$entry->transaction?->reference, $entry->transaction?->type, $entry->transaction?->description, $entry->account?->code.' '.$entry->account?->name, $entry->debit, $entry->credit, $entry->transaction?->posted_at]);
            }
        });
    }
}
