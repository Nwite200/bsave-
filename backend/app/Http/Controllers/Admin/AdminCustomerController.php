<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Services\AuditLogger;
use App\Services\CommunicationService;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AdminCustomerController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
        private readonly CommunicationService $communications,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Customer::query()->with(['branch:id,name', 'user:id,email,email_verified_at,last_login_at'])
            ->withCount(['applications', 'loans'])
            ->withSum('loans as outstanding_total', 'outstanding_balance');

        if ($search = trim($request->string('search')->toString())) {
            $query->where(function ($q) use ($search) {
                $q->where('reference', 'ilike', "%{$search}%")
                    ->orWhere('first_name', 'ilike', "%{$search}%")
                    ->orWhere('last_name', 'ilike', "%{$search}%")
                    ->orWhere('phone', 'ilike', "%{$search}%")
                    ->orWhere('email', 'ilike', "%{$search}%");
            });
        }
        if ($request->filled('kyc_status')) {
            $query->where('kyc_status', $request->string('kyc_status'));
        }
        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->integer('branch_id'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('created_at', '>=', $request->date('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('created_at', '<=', $request->date('date_to'));
        }

        return response()->json($query->latest()->paginate($request->integer('per_page', 15))->withQueryString());
    }

    public function show(Customer $customer): JsonResponse
    {
        $customer->load([
            'user:id,email,email_verified_at,last_login_at,status', 'branch', 'addresses',
            'documents', 'kycRecord', 'verifications', 'businesses', 'guarantors',
            'savingsGoals', 'complaints',
        ]);

        return response()->json([
            'data' => $customer,
            'applications' => $customer->applications()->latest()->limit(10)->get(),
            'loans' => $customer->loans()->with('schedules')->latest()->get(),
            'payments' => $customer->payments()->with('loan:id,reference')->latest()->limit(10)->get(),
            'summary' => [
                'active_loans' => $customer->activeLoans()->count(),
                'total_outstanding' => (float) $customer->activeLoans()->sum('outstanding_balance'),
                'total_repaid' => (float) $customer->payments()->where('status', 'confirmed')->sum('amount'),
                'applications' => $customer->applications()->count(),
            ],
        ]);
    }

    public function update(Request $request, Customer $customer): JsonResponse
    {
        $data = $request->validate([
            'notes' => ['nullable', 'string', 'max:3000'],
            'branch_id' => ['nullable', 'exists:branches,id'],
            'credit_score' => ['nullable', 'integer', 'min:0', 'max:1000'],
            'is_blacklisted' => ['boolean'],
        ]);

        $old = $customer->only(array_keys($data));
        $customer->update($data);
        $this->audit->record('customer.updated_by_staff', 'Staff updated customer record', $customer, $old, $data);

        return response()->json(['message' => 'Customer record updated.', 'data' => $customer->fresh()]);
    }

    public function sendMessage(Request $request, Customer $customer): JsonResponse
    {
        $data = $request->validate([
            'channel' => ['required', 'in:in_app,email,sms,whatsapp'],
            'subject' => ['required', 'string', 'max:150'],
            'message' => ['required', 'string', 'min:10', 'max:2000'],
        ]);

        if ($data['channel'] === 'in_app') {
            $this->notifications->inApp($customer, $data['subject'], $data['message'], 'staff_message');
        } else {
            $this->communications->send($customer, $data['channel'], 'staff_custom_message', [
                'subject' => $data['subject'],
                'message' => $data['message'],
            ], null, 'staff-message-'.$customer->id.'-'.now()->timestamp);
        }

        $this->audit->record('customer.message_sent', 'Staff sent a customer message', $customer, [], ['channel' => $data['channel']]);

        return response()->json(['message' => 'Message queued via '.$data['channel'].'.']);
    }
}
