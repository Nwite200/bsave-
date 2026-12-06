<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Loan;
use App\Models\LoanSchedule;
use App\Models\PaymentRecord;
use App\Services\AuditLogger;
use App\Services\LedgerService;
use App\Services\LoanCalculator;
use App\Services\NotificationService;
use App\Services\RegulatoryGate;
use App\Services\RepaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AdminLoanController extends Controller
{
    public function __construct(
        private readonly RegulatoryGate $gate,
        private readonly RepaymentService $repayments,
        private readonly LedgerService $ledger,
        private readonly LoanCalculator $calculator,
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Loan::query()->with(['customer:id,reference,first_name,last_name,phone', 'product:id,name,category'])
            ->withCount('schedules');

        if ($request->filled('status')) {
            $request->string('status') === 'active'
                ? $query->whereIn('status', Loan::ACTIVE_STATUSES)
                : $query->where('status', $request->string('status'));
        }
        if ($request->filled('category')) {
            $query->whereHas('application', fn ($q) => $q->where('category', $request->string('category')));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('created_at', '>=', $request->date('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('created_at', '<=', $request->date('date_to'));
        }
        if ($search = trim($request->string('search')->toString())) {
            $query->where(fn ($q) => $q->where('reference', 'ilike', "%{$search}%")
                ->orWhereHas('customer', fn ($c) => $c->where('first_name', 'ilike', "%{$search}%")
                    ->orWhere('last_name', 'ilike', "%{$search}%")
                    ->orWhere('reference', 'ilike', "%{$search}%")));
        }

        return response()->json([
            'loans' => $query->latest()->paginate($request->integer('per_page', 15))->withQueryString(),
            'summary' => [
                'active' => Loan::whereIn('status', Loan::ACTIVE_STATUSES)->count(),
                'outstanding' => (float) Loan::whereIn('status', Loan::ACTIVE_STATUSES)->sum('outstanding_balance'),
                'disbursed' => (float) Loan::sum('amount_disbursed'),
                'overdue' => Loan::where('status', 'overdue')->count(),
            ],
        ]);
    }

    public function show(Loan $loan): JsonResponse
    {
        $loan->load([
            'customer.user:id,name,email', 'customer.kycRecord', 'application.approvals.approver:id,name',
            'product', 'schedules', 'payments.allocations', 'payments.confirmer:id,name',
            'transactions', 'securityDeposit', 'insurance', 'approver:id,name', 'disburser:id,name',
        ]);

        return response()->json([
            'data' => $loan,
            'settlement' => $loan->isActive() ? $this->calculator->settlementQuote($loan) : null,
            'ledger' => \App\Models\LedgerTransaction::where('source_type', Loan::class)->where('source_id', $loan->id)
                ->with('entries.account')->latest()->get(),
        ]);
    }

    public function disburse(Request $request, Loan $loan): JsonResponse
    {
        $this->gate->assertLiveLendingAllowed();

        $data = $request->validate([
            'disbursement_reference' => ['required', 'string', 'max:100'],
            'confirm' => ['accepted'],
        ]);

        if ($loan->status !== 'awaiting_disbursement') {
            throw ValidationException::withMessages(['status' => 'This loan is not awaiting disbursement.']);
        }
        if ($loan->approved_by === $request->user()->id) {
            throw ValidationException::withMessages(['approver' => 'Maker-checker control: the approver cannot also disburse this loan.']);
        }
        if (! $loan->application?->agreement_accepted_at) {
            throw ValidationException::withMessages(['agreement' => 'The customer has not accepted the loan agreement.']);
        }
        if ($loan->customer->kyc_status !== 'verified') {
            throw ValidationException::withMessages(['kyc' => 'KYC must be verified before disbursement.']);
        }

        DB::transaction(function () use ($loan, $request, $data) {
            $loan->update([
                'status' => 'active',
                'amount_disbursed' => $loan->principal,
                'disbursed_by' => $request->user()->id,
                'disbursement_reference' => $data['disbursement_reference'],
                'disbursed_at' => now(),
                'environment' => 'live',
                'is_test' => false,
            ]);

            $deposit = $loan->securityDeposit;
            if ($deposit && $deposit->status === 'pending') {
                $deposit->update([
                    'amount_collected' => $deposit->amount_required,
                    'status' => 'held',
                    'collected_at' => now(),
                ]);
            }

            $loan->insurance()->create([
                'customer_id' => $loan->customer_id,
                'premium_amount' => $loan->insurance_amount,
                'cover_amount' => $loan->principal,
                'status' => 'active',
                'starts_at' => today(),
                'ends_at' => $loan->maturity_date,
                'provider' => 'pending_authorised_insurer',
            ]);

            $this->ledger->recordDisbursement($loan, (bool) (\App\Models\SystemSetting::get('deposit_withheld_from_principal', true)));

            $loan->application->update(['status' => 'active']);
            $this->audit->record('loan.disbursed', "Loan {$loan->reference} disbursed", $loan, [], ['reference' => $data['disbursement_reference']]);
            $this->notifications->inApp($loan->customer, 'Loan disbursed', "Loan {$loan->reference} is active. Your first repayment is due {$loan->first_due_date?->toFormattedDateString()}.", 'loan');
        });

        return response()->json(['message' => 'Loan disbursed and posted to the ledger.', 'data' => $loan->fresh()->load('schedules')]);
    }

    public function recordPayment(Request $request, Loan $loan): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'method' => ['required', 'in:cash,transfer,card,direct_debit,provider'],
            'provider' => ['nullable', 'string', 'max:60'],
            'provider_reference' => ['nullable', 'string', 'max:120'],
            'paid_at' => ['nullable', 'date', 'before_or_equal:now'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'idempotency_key' => ['nullable', 'string', 'max:120'],
        ]);

        $result = $this->repayments->confirm($loan, array_merge($data, [
            'idempotency_key' => $data['idempotency_key'] ?? 'manual-'.Str::uuid(),
        ]), $request->user());

        return response()->json([
            'message' => $result['was_existing'] ? 'This payment was already recorded (idempotent replay).' : 'Payment confirmed and posted.',
            'was_existing' => $result['was_existing'],
            'data' => $result['payment'],
        ], $result['was_existing'] ? 200 : 201);
    }

    public function reversePayment(Request $request, PaymentRecord $payment): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:10', 'max:1000']]);
        $payment = $this->repayments->reverse($payment, $request->user(), $data['reason']);

        return response()->json(['message' => 'Payment reversed. The original record is retained.', 'data' => $payment]);
    }

    public function refundDeposit(Request $request, Loan $loan): JsonResponse
    {
        $data = $request->validate([
            'reference' => ['required', 'string', 'max:100'],
            'confirm' => ['accepted'],
        ]);
        $deposit = $loan->securityDeposit;
        if (! $deposit) {
            throw ValidationException::withMessages(['deposit' => 'No security deposit exists for this loan.']);
        }

        $deposit = $this->repayments->refundDeposit($deposit, $request->user(), $data['reference']);

        return response()->json(['message' => 'Security deposit released and ledger posted.', 'data' => $deposit]);
    }

    public function settlement(Loan $loan): JsonResponse
    {
        return response()->json(['data' => $this->calculator->settlementQuote($loan->load('schedules'))]);
    }

    public function refreshStatus(Loan $loan): JsonResponse
    {
        $loan = $this->repayments->recompute($loan);

        return response()->json(['message' => 'Loan statuses refreshed from posted records.', 'data' => $loan]);
    }
}
