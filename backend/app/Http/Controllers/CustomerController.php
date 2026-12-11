<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use App\Models\CustomerDocument;
use App\Models\CustomerKycRecord;
use App\Models\VerificationRequest;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CustomerController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $customer = $this->customer($request)->load([
            'addresses', 'kycRecord', 'businesses', 'guarantors', 'consents', 'documents',
            'branch', 'user',
        ]);

        return response()->json(['data' => $customer]);
    }

    public function dashboard(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $activeLoan = $customer->activeLoans()->with('schedules')->latest()->first();
        $nextDue = $activeLoan?->schedules()->whereIn('status', ['pending', 'partial', 'overdue'])->orderBy('due_date')->first();
        $deposit = $activeLoan?->securityDeposit;

        $recentActivities = $customer->user->notifications()->latest()->limit(6)->get();

        return response()->json([
            'customer' => [
                'reference' => $customer->reference,
                'name' => $customer->full_name,
                'kyc_status' => $customer->kyc_status,
                'phone_verified' => (bool) $customer->phone_verified_at,
                'email_verified' => (bool) $customer->user->email_verified_at,
            ],
            'active_loan' => $activeLoan ? [
                'reference' => $activeLoan->reference,
                'status' => $activeLoan->status,
                'principal' => $activeLoan->principal,
                'outstanding_balance' => $activeLoan->outstanding_balance,
                'total_repayment' => $activeLoan->total_repayment,
                'monthly_instalment' => $activeLoan->monthly_instalment,
                'next_due_date' => $nextDue?->due_date,
                'next_due_amount' => $nextDue ? bcsub((string) $nextDue->total_due, (string) $nextDue->amount_paid, 2) : null,
                'remaining_instalments' => $activeLoan->schedules()->whereIn('status', ['pending', 'partial', 'overdue'])->count(),
                'total_paid' => $activeLoan->total_paid,
            ] : null,
            'applications' => [
                'total' => $customer->applications()->count(),
                'pending' => $customer->applications()->whereIn('status', ['submitted', 'pending_kyc', 'under_review', 'info_required'])->count(),
                'latest_status' => $customer->applications()->latest()->value('status'),
            ],
            'security_deposit' => $deposit ? [
                'reference' => $deposit->reference,
                'status' => $deposit->status,
                'amount_required' => $deposit->amount_required,
                'amount_held' => $deposit->amount_collected,
            ] : null,
            'savings' => [
                'goals' => $customer->savingsGoals()->count(),
                'active_goals' => $customer->savingsGoals()->where('status', 'active')->count(),
                'target_total' => $customer->savingsGoals()->where('status', 'active')->sum('target_amount'),
                'planner_only' => true,
            ],
            'recent_activities' => $recentActivities,
        ]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $customer = $this->customer($request);

        $data = $request->validate([
            'first_name' => ['sometimes', 'string', 'max:80'],
            'middle_name' => ['nullable', 'string', 'max:80'],
            'last_name' => ['sometimes', 'string', 'max:80'],
            'date_of_birth' => ['nullable', 'date', 'before:today', 'after:1900-01-01'],
            'gender' => ['nullable', 'in:female,male,other,prefer_not_to_say'],
            'marital_status' => ['nullable', 'in:single,married,divorced,widowed,other'],
            'phone' => ['sometimes', 'string', 'max:20', 'regex:/^(\+?234|0)[789][01]\d{8}$/'],
            'employment_type' => ['nullable', 'in:employed,self_employed,business_owner,unemployed,student,retired'],
            'employer_name' => ['nullable', 'string', 'max:150'],
            'job_title' => ['nullable', 'string', 'max:120'],
            'employment_started_on' => ['nullable', 'date', 'before_or_equal:today'],
            'monthly_income' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'other_monthly_income' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'business_name' => ['nullable', 'string', 'max:150'],
            'business_registration_number' => ['nullable', 'string', 'max:60'],
            'business_sector' => ['nullable', 'string', 'max:100'],
            'business_address' => ['nullable', 'string', 'max:255'],
            'next_of_kin_name' => ['nullable', 'string', 'max:150'],
            'next_of_kin_phone' => ['nullable', 'string', 'max:20'],
            'next_of_kin_relationship' => ['nullable', 'string', 'max:60'],
        ]);

        $old = $customer->only(array_keys($data));
        $customer->update($data);
        if (isset($data['phone']) && $data['phone'] !== $customer->phone) {
            // handled below after normalisation
        }
        $request->user()->update(['name' => $customer->fresh()->full_name]);

        $sensitive = array_intersect(array_keys($data), ['date_of_birth', 'phone', 'first_name', 'last_name']);
        if ($sensitive && $customer->kyc_status === 'verified') {
            $customer->update(['kyc_status' => 'pending']);
            $this->audit->record('kyc.re_review_required', 'Sensitive profile change requires KYC re-review', $customer);
        }

        $this->audit->record('customer.profile_updated', 'Customer profile updated', $customer, $old, $data);

        return response()->json(['message' => 'Profile updated.', 'data' => $customer->fresh()->load(['addresses', 'kycRecord'])]);
    }

    public function storeAddress(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'type' => ['required', 'in:residential,work,business,mailing'],
            'line1' => ['required', 'string', 'max:200'],
            'line2' => ['nullable', 'string', 'max:200'],
            'city' => ['required', 'string', 'max:100'],
            'state' => ['required', 'string', 'max:100'],
            'country' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'is_primary' => ['boolean'],
        ]);

        $address = DB::transaction(function () use ($customer, $data) {
            if (! empty($data['is_primary'])) {
                $customer->addresses()->update(['is_primary' => false]);
            }
            if ($customer->addresses()->count() === 0) {
                $data['is_primary'] = true;
            }

            return $customer->addresses()->create(array_merge($data, ['country' => $data['country'] ?? 'Nigeria']));
        });

        $this->audit->record('customer.address_added', 'Customer address added', $address);

        return response()->json(['message' => 'Address saved.', 'data' => $address], 201);
    }

    public function updateAddress(Request $request, \App\Models\CustomerAddress $address): JsonResponse
    {
        $customer = $this->customer($request);
        abort_unless($address->customer_id === $customer->id, 404);

        $data = $request->validate([
            'type' => ['sometimes', 'in:residential,work,business,mailing'],
            'line1' => ['sometimes', 'string', 'max:200'],
            'line2' => ['nullable', 'string', 'max:200'],
            'city' => ['sometimes', 'string', 'max:100'],
            'state' => ['sometimes', 'string', 'max:100'],
            'country' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'is_primary' => ['boolean'],
        ]);

        if (! empty($data['is_primary'])) {
            $customer->addresses()->where('id', '!=', $address->id)->update(['is_primary' => false]);
        }
        $address->update($data);

        return response()->json(['message' => 'Address updated.', 'data' => $address->fresh()]);
    }

    public function storeBusiness(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'rc_number' => ['nullable', 'string', 'max:60'],
            'sector' => ['nullable', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:255'],
            'monthly_revenue' => ['nullable', 'numeric', 'min:0'],
            'years_operating' => ['nullable', 'integer', 'min:0', 'max:100'],
            'employees' => ['nullable', 'integer', 'min:0', 'max:100000'],
        ]);

        $business = $customer->businesses()->create($data);
        $customer->update([
            'business_name' => $data['name'],
            'business_registration_number' => $data['rc_number'] ?? $customer->business_registration_number,
            'business_sector' => $data['sector'] ?? $customer->business_sector,
            'business_address' => $data['address'] ?? $customer->business_address,
        ]);

        return response()->json(['message' => 'Business details saved.', 'data' => $business], 201);
    }

    public function storeGuarantor(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'full_name' => ['required', 'string', 'max:150'],
            'phone' => ['required', 'string', 'max:20'],
            'email' => ['nullable', 'email', 'max:150'],
            'relationship' => ['required', 'string', 'max:60'],
            'occupation' => ['nullable', 'string', 'max:100'],
            'employer' => ['nullable', 'string', 'max:150'],
            'address' => ['nullable', 'string', 'max:255'],
            'id_type' => ['nullable', 'string', 'max:40'],
            'id_last4' => ['nullable', 'digits:4'],
            'consent' => ['accepted'],
        ], ['consent.accepted' => 'The guarantor must consent to being recorded.']);

        $guarantor = $customer->guarantors()->create(array_merge(
            collect($data)->except('consent')->all(),
            ['status' => 'pending', 'consent_at' => now()]
        ));
        $this->audit->record('guarantor.added', 'Guarantor added to customer profile', $guarantor);

        return response()->json(['message' => 'Guarantor recorded. Verification is pending.', 'data' => $guarantor], 201);
    }

    public function documents(Request $request): JsonResponse
    {
        $customer = $this->customer($request);

        return response()->json(['data' => $customer->documents()->latest()->get()]);
    }

    public function uploadDocument(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,pdf', 'max:5120'],
            'type' => ['required', 'in:government_id,proof_of_address,selfie,bank_statement,payslip,business_registration,utility_bill,other'],
            'title' => ['nullable', 'string', 'max:120'],
        ]);

        $file = $request->file('file');
        $path = $file->store('customer-documents/'.$customer->id, 'local');

        $document = $customer->documents()->create([
            'type' => $data['type'],
            'title' => $data['title'] ?? Str::headline($data['type']),
            'path' => $path,
            'original_name' => $file->getClientOriginalName(),
            'mime_type' => $file->getClientMimeType(),
            'size' => $file->getSize(),
            'status' => 'pending',
        ]);

        $this->audit->record('document.uploaded', "Document {$document->type} uploaded", $document);

        return response()->json([
            'message' => 'Document uploaded securely. It is pending review.',
            'data' => $document->only(['id', 'type', 'title', 'original_name', 'mime_type', 'size', 'status', 'created_at']),
        ], 201);
    }

    public function downloadDocument(Request $request, CustomerDocument $document)
    {
        $customer = $this->customer($request);
        abort_unless($document->customer_id === $customer->id, 404);
        abort_unless(Storage::disk('local')->exists($document->path), 404);

        $this->audit->record('document.downloaded', 'Customer downloaded their document', $document);

        return Storage::disk('local')->download($document->path, $document->original_name);
    }

    public function submitKyc(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'nin' => ['nullable', 'digits:11'],
            'bvn' => ['nullable', 'digits:11'],
            'declare_accurate' => ['accepted'],
            'consent_verification' => ['accepted'],
        ]);

        $requiredTypes = ['government_id', 'proof_of_address', 'selfie'];
        $missing = collect($requiredTypes)->reject(fn ($type) => $customer->documents()->where('type', $type)->whereIn('status', ['pending', 'verified'])->exists());
        if ($missing->isNotEmpty()) {
            throw ValidationException::withMessages([
                'documents' => 'Upload the following before submitting: '.$missing->map(fn ($t) => Str::headline($t))->implode(', ').'.',
            ]);
        }

        DB::transaction(function () use ($customer, $data) {
            $kyc = CustomerKycRecord::firstOrCreate(['customer_id' => $customer->id], [
                'overall_status' => 'not_started',
            ]);

            $metadata = $kyc->metadata ?? [];
            if (! empty($data['nin'])) {
                $kyc->nin_last4 = substr($data['nin'], -4);
                $kyc->nin_fingerprint = hash_hmac('sha256', (string) $data['nin'], (string) config('app.key'));
                $metadata['nin_hash'] = Hash::make($data['nin']);
                $metadata['nin_submitted_at'] = now()->toIso8601String();
            }
            if (! empty($data['bvn'])) {
                $kyc->bvn_last4 = substr($data['bvn'], -4);
                $kyc->bvn_fingerprint = hash_hmac('sha256', (string) $data['bvn'], (string) config('app.key'));
                $metadata['bvn_hash'] = Hash::make($data['bvn']);
                $metadata['bvn_submitted_at'] = now()->toIso8601String();
            }
            $kyc->metadata = $metadata;
            $kyc->overall_status = 'pending';
            $kyc->document_status = 'pending';
            $kyc->save();

            foreach (['nin', 'bvn', 'liveness', 'address'] as $type) {
                VerificationRequest::firstOrCreate(
                    ['customer_id' => $customer->id, 'type' => $type, 'status' => 'awaiting_provider'],
                    [
                        'reference' => 'VR-'.strtoupper(Str::random(12)),
                        'request_payload' => ['submitted' => true],
                        'requested_at' => now(),
                    ]
                );
            }

            $customer->consents()->create([
                'type' => 'kyc_verification',
                'version' => '1.0',
                'granted' => true,
                'ip_address' => request()->ip(),
                'granted_at' => now(),
            ]);
            $customer->update(['kyc_status' => 'pending', 'onboarding_step' => 'kyc_review']);
        });

        $this->audit->record('kyc.submitted', 'Customer submitted KYC for review', $customer);

        return response()->json([
            'message' => 'KYC submitted for review. Provider checks remain in awaiting-provider state until an authorised integration is activated.',
            'kyc_status' => 'pending',
        ]);
    }

    public function kycStatus(Request $request): JsonResponse
    {
        $customer = $this->customer($request)->load(['kycRecord', 'documents', 'verifications']);

        return response()->json([
            'data' => [
                'customer_kyc_status' => $customer->kyc_status,
                'record' => $customer->kycRecord,
                'documents' => $customer->documents()->latest()->get()->makeHidden('path'),
                'verifications' => $customer->verifications,
                'provider_mode' => 'awaiting_provider',
            ],
        ]);
    }

    private function customer(Request $request): Customer
    {
        return $request->user()->customer;
    }
}
