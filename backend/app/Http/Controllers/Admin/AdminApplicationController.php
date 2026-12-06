<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\LoanProduct;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\LoanApplicationService;
use App\Services\LoanCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AdminApplicationController extends Controller
{
    public function __construct(
        private readonly LoanApplicationService $service,
        private readonly LoanCalculator $calculator,
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = LoanApplication::query()->with(['customer:id,reference,first_name,last_name,phone,kyc_status', 'officer:id,name'])
            ->withCount('approvals');

        if ($request->filled('status')) {
            $request->string('status') === 'pending'
                ? $query->whereIn('status', ['submitted', 'pending_kyc', 'under_review', 'info_required'])
                : $query->where('status', $request->string('status'));
        }
        if ($request->filled('category')) {
            $query->where('category', $request->string('category'));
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
            'applications' => $query->latest()->paginate($request->integer('per_page', 15))->withQueryString(),
            'summary' => [
                'pending' => LoanApplication::whereIn('status', ['submitted', 'pending_kyc', 'under_review', 'info_required'])->count(),
                'approved' => LoanApplication::whereIn('status', ['approved', 'awaiting_acceptance', 'awaiting_disbursement'])->count(),
                'rejected' => LoanApplication::where('status', 'rejected')->count(),
                'value_pending' => (float) LoanApplication::whereIn('status', ['submitted', 'pending_kyc', 'under_review', 'info_required'])->sum('principal'),
            ],
        ]);
    }

    public function show(LoanApplication $application): JsonResponse
    {
        $application->load([
            'customer.user:id,name,email,email_verified_at', 'customer.kycRecord', 'customer.documents',
            'customer.addresses', 'customer.businesses', 'customer.guarantors',
            'product', 'approvals.approver:id,name', 'guarantor', 'business', 'officer:id,name', 'loan.schedules',
        ]);

        return response()->json([
            'data' => $application,
            'affordability' => [
                'monthly_instalment' => $application->monthly_instalment,
                'stated_monthly_income' => $application->customer->monthly_income,
                'instalment_to_income_percent' => bccomp((string) $application->customer->monthly_income, '0', 2) === 1
                    ? round(((float) $application->monthly_instalment / (float) $application->customer->monthly_income) * 100, 1)
                    : null,
                'note' => 'Affordability is an indicative operational calculation and not a credit decision.',
            ],
            'history' => $application->customer->applications()->where('id', '!=', $application->id)->latest()->limit(5)->get(['id', 'reference', 'principal', 'status', 'created_at']),
        ]);
    }

    public function assign(Request $request, LoanApplication $application): JsonResponse
    {
        $data = $request->validate([
            'assigned_officer_id' => ['nullable', 'exists:users,id'],
            'status' => ['nullable', 'in:under_review,info_required'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        if (! empty($data['assigned_officer_id'])) {
            $officer = User::findOrFail($data['assigned_officer_id']);
            if ($officer->isCustomer()) {
                throw ValidationException::withMessages(['assigned_officer_id' => 'Select a staff member.']);
            }
        }

        $old = $application->only(['assigned_officer_id', 'status']);
        $application->update(array_filter([
            'assigned_officer_id' => $data['assigned_officer_id'] ?? $application->assigned_officer_id,
            'status' => $data['status'] ?? 'under_review',
        ], fn ($v) => $v !== null));
        $this->audit->record('application.assigned', 'Application assigned for review', $application, $old, $application->only(['assigned_officer_id', 'status']));

        return response()->json(['message' => 'Application updated.', 'data' => $application->fresh()->load('officer:id,name')]);
    }

    public function requestInformation(Request $request, LoanApplication $application): JsonResponse
    {
        $data = $request->validate(['message' => ['required', 'string', 'min:10', 'max:1500']]);
        $application->update(['status' => 'info_required', 'information_requested_at' => now()]);

        app(\App\Services\NotificationService::class)->inApp(
            $application->customer,
            'More information needed',
            $data['message'],
            'application',
            ['application_reference' => $application->reference]
        );
        $this->audit->record('application.info_requested', 'Additional information requested', $application);

        return response()->json(['message' => 'Customer notified.']);
    }

    public function approve(Request $request, LoanApplication $application): JsonResponse
    {
        $data = $request->validate(['notes' => ['nullable', 'string', 'max:1500']]);
        $application = $this->service->approve($application, $request->user(), $data['notes'] ?? null);

        return response()->json(['message' => 'Application approved and awaiting customer acceptance.', 'data' => $application]);
    }

    public function reject(Request $request, LoanApplication $application): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:10', 'max:1500']]);
        $application = $this->service->reject($application, $request->user(), $data['reason']);

        return response()->json(['message' => 'Application rejected.', 'data' => $application]);
    }

    public function quote(Request $request): JsonResponse
    {
        $data = $request->validate([
            'loan_product_id' => ['required', 'exists:loan_products,id'],
            'principal' => ['required', 'numeric', 'gt:0'],
            'duration_months' => ['required', 'integer', 'min:1', 'max:60'],
            'first_due_date' => ['nullable', 'date', 'after:today'],
        ]);

        $product = LoanProduct::findOrFail($data['loan_product_id']);
        $quote = $this->service->quoteForProduct($product, (string) $data['principal'], (int) $data['duration_months'], $data['first_due_date'] ?? null);

        return response()->json(['data' => $quote]);
    }
}
