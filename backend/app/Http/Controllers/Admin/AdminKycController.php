<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\CustomerDocument;
use App\Models\CustomerKycRecord;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class AdminKycController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Customer::query()->with(['kycRecord', 'branch:id,name'])
            ->withCount(['documents as pending_documents_count' => fn ($q) => $q->where('status', 'pending')]);

        if ($request->filled('status')) {
            $query->where('kyc_status', $request->string('status'));
        } else {
            $query->whereIn('kyc_status', ['pending', 'rejected', 'not_started']);
        }
        if ($search = trim($request->string('search')->toString())) {
            $query->where(fn ($q) => $q->where('reference', 'ilike', "%{$search}%")
                ->orWhere('first_name', 'ilike', "%{$search}%")
                ->orWhere('last_name', 'ilike', "%{$search}%")
                ->orWhere('phone', 'ilike', "%{$search}%"));
        }

        return response()->json([
            'customers' => $query->latest()->paginate($request->integer('per_page', 15))->withQueryString(),
            'documents_pending' => CustomerDocument::where('status', 'pending')->with('customer:id,reference,first_name,last_name')->latest()->limit(8)->get(),
            'summary' => [
                'pending' => Customer::where('kyc_status', 'pending')->count(),
                'verified' => Customer::where('kyc_status', 'verified')->count(),
                'rejected' => Customer::where('kyc_status', 'rejected')->count(),
                'documents_pending' => CustomerDocument::where('status', 'pending')->count(),
            ],
        ]);
    }

    public function show(Customer $customer): JsonResponse
    {
        $customer->load(['kycRecord', 'documents', 'verifications.provider', 'consents', 'addresses', 'user:id,email,email_verified_at']);

        return response()->json(['data' => $customer]);
    }

    public function reviewDocument(Request $request, CustomerDocument $document): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', 'in:verified,rejected'],
            'review_notes' => ['required_if:status,rejected', 'nullable', 'string', 'max:1000'],
        ]);

        $document->update([
            'status' => $data['status'],
            'review_notes' => $data['review_notes'] ?? null,
            'reviewed_by' => $request->user()->id,
            'reviewed_at' => now(),
        ]);

        $kyc = CustomerKycRecord::firstOrCreate(['customer_id' => $document->customer_id], ['overall_status' => 'pending']);
        $kyc->update([
            'document_status' => $document->customer->documents()->where('status', 'verified')->exists() ? 'partially_verified' : 'pending',
        ]);

        $this->audit->record('kyc.document_reviewed', "Document {$document->id} {$data['status']}", $document, [], $data);
        $this->notifications->inApp(
            $document->customer,
            'KYC document reviewed',
            $data['status'] === 'verified' ? 'A submitted document was verified.' : 'A submitted document was rejected. Please review the notes and upload a replacement.',
            'kyc'
        );

        return response()->json(['message' => 'Document review saved.', 'data' => $document->fresh()]);
    }

    public function verify(Request $request, Customer $customer): JsonResponse
    {
        $data = $request->validate(['notes' => ['nullable', 'string', 'max:1000']]);
        $required = ['government_id', 'proof_of_address', 'selfie'];
        $unverified = collect($required)->reject(fn ($type) => $customer->documents()->where('type', $type)->where('status', 'verified')->exists());

        if ($unverified->isNotEmpty()) {
            throw ValidationException::withMessages([
                'documents' => 'Verify the required documents first: '.$unverified->map(fn ($t) => str_replace('_', ' ', $t))->implode(', ').'.',
            ]);
        }

        DB::transaction(function () use ($customer, $data, $request) {
            $kyc = CustomerKycRecord::firstOrCreate(['customer_id' => $customer->id]);
            $metadata = $kyc->metadata ?? [];
            $metadata['review_basis'] = 'manual_document_review';
            $metadata['provider_checks'] = 'awaiting_authorised_provider';
            $kyc->update([
                'overall_status' => 'verified',
                'document_status' => 'verified',
                'reviewed_by' => $request->user()->id,
                'review_notes' => $data['notes'] ?? null,
                'verified_at' => now(),
                'metadata' => $metadata,
            ]);
            $customer->update(['kyc_status' => 'verified', 'onboarding_step' => 'verified']);
        });

        $this->audit->record('kyc.verified', 'Customer KYC verified by manual document review', $customer);
        $this->notifications->inApp($customer, 'Identity verified', 'Your KYC review is complete. You can now submit or progress loan applications.', 'kyc');

        return response()->json(['message' => 'Customer KYC verified. Provider checks remain separately tracked.', 'data' => $customer->fresh()->load('kycRecord')]);
    }

    public function reject(Request $request, Customer $customer): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:10', 'max:1000']]);

        DB::transaction(function () use ($customer, $data, $request) {
            $kyc = CustomerKycRecord::firstOrCreate(['customer_id' => $customer->id]);
            $kyc->update([
                'overall_status' => 'rejected',
                'reviewed_by' => $request->user()->id,
                'review_notes' => $data['reason'],
            ]);
            $customer->update(['kyc_status' => 'rejected', 'onboarding_step' => 'kyc_rejected']);
        });

        $this->audit->record('kyc.rejected', 'Customer KYC rejected: '.$data['reason'], $customer);
        $this->notifications->inApp($customer, 'KYC review update', 'Your KYC submission needs attention: '.$data['reason'], 'kyc');

        return response()->json(['message' => 'KYC rejected and customer notified.']);
    }

    public function downloadDocument(CustomerDocument $document)
    {
        abort_unless(Storage::disk('local')->exists($document->path), 404);
        $this->audit->record('kyc.document_downloaded', 'Staff downloaded a KYC document', $document);

        return Storage::disk('local')->download($document->path, $document->original_name);
    }
}
