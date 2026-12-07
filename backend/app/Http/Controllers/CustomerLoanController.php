<?php

namespace App\Http\Controllers;

use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\PaymentRecord;
use App\Services\LoanApplicationService;
use App\Services\LoanCalculator;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class CustomerLoanController extends Controller
{
    public function __construct(
        private readonly LoanApplicationService $applications,
        private readonly LoanCalculator $calculator,
        private readonly NotificationService $notifications,
    ) {}

    public function applications(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        $query = $customer->applications()->with('loan')->latest();

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        return response()->json($query->paginate($request->integer('per_page', 10))->withQueryString());
    }

    public function storeApplication(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        $data = $request->validate([
            'loan_product_id' => ['required', 'integer', 'exists:loan_products,id'],
            'principal' => ['required', 'numeric', 'gt:0'],
            'duration_months' => ['required', 'integer', 'min:1', 'max:60'],
            'purpose' => ['required', 'string', 'min:10', 'max:1000'],
            'requested_first_due_date' => ['nullable', 'date', 'after:today'],
            'guarantor_id' => ['nullable', 'integer', 'exists:guarantors,id'],
            'business_id' => ['nullable', 'integer', 'exists:businesses,id'],
        ]);

        if (! empty($data['guarantor_id'])) {
            abort_unless($customer->guarantors()->whereKey($data['guarantor_id'])->exists(), 404);
        }
        if (! empty($data['business_id'])) {
            abort_unless($customer->businesses()->whereKey($data['business_id'])->exists(), 404);
        }

        $application = $this->applications->submit($customer, $data);

        return response()->json([
            'message' => $application->status === 'pending_kyc'
                ? 'Application received. Complete KYC to move it into review.'
                : 'Application submitted. Our credit team will review it.',
            'data' => $application->load('customer'),
        ], 201);
    }

    public function showApplication(Request $request, LoanApplication $application): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($application->customer_id === $customer->id, 404);

        return response()->json(['data' => $application->load(['approvals.approver:id,name', 'loan', 'guarantor'])]);
    }

    public function acceptApplication(Request $request, LoanApplication $application): JsonResponse
    {
        abort_unless($application->customer_id === $request->user()->customer->id, 404);
        $loan = $this->applications->acceptAgreement($application);

        return response()->json([
            'message' => 'Agreement accepted. The loan is awaiting authorised disbursement.',
            'data' => $loan->load('schedules'),
        ]);
    }

    public function cancelApplication(Request $request, LoanApplication $application): JsonResponse
    {
        abort_unless($application->customer_id === $request->user()->customer->id, 404);
        if (! in_array($application->status, ['draft', 'submitted', 'pending_kyc', 'info_required'], true)) {
            throw ValidationException::withMessages(['status' => 'This application can no longer be cancelled online.']);
        }

        $application->update(['status' => 'cancelled']);
        $this->notifications->inApp($request->user(), 'Application cancelled', "Application {$application->reference} was cancelled.", 'application');

        return response()->json(['message' => 'Application cancelled.']);
    }

    public function loans(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        $query = $customer->loans()->with(['schedules', 'securityDeposit'])->latest();

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        return response()->json($query->paginate($request->integer('per_page', 10))->withQueryString());
    }

    public function showLoan(Request $request, Loan $loan): JsonResponse
    {
        abort_unless($loan->customer_id === $request->user()->customer->id, 404);
        $loan->load(['schedules', 'payments.allocations', 'securityDeposit', 'insurance', 'transactions']);

        return response()->json(['data' => $loan]);
    }

    public function settlement(Request $request, Loan $loan): JsonResponse
    {
        abort_unless($loan->customer_id === $request->user()->customer->id, 404);
        abort_unless($loan->isActive(), 422);

        return response()->json(['data' => $this->calculator->settlementQuote($loan->load('schedules'))]);
    }

    public function payments(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        $query = $customer->payments()->with('loan:id,reference,status')->latest();

        return response()->json($query->paginate($request->integer('per_page', 15))->withQueryString());
    }

    public function receipt(Request $request, PaymentRecord $payment): JsonResponse
    {
        abort_unless($payment->customer_id === $request->user()->customer->id, 404);
        $payment->load(['loan', 'allocations', 'customer']);

        return response()->json(['data' => [
            'receipt_number' => $payment->receipt_number,
            'payment_reference' => $payment->reference,
            'paid_at' => $payment->paid_at,
            'amount' => $payment->amount,
            'method' => $payment->method,
            'status' => $payment->status,
            'loan_reference' => $payment->loan->reference,
            'customer_name' => $payment->customer->full_name,
            'customer_reference' => $payment->customer->reference,
            'allocations' => $payment->allocations->groupBy('component')->map->sum('amount'),
            'issuer' => [
                'name' => \App\Models\SystemSetting::get('brand_name', 'Budget S Bank'),
                'note' => 'System-generated receipt. Phase 1 payments are recorded manually and are not a bank deposit confirmation.',
            ],
        ]]);
    }
}
