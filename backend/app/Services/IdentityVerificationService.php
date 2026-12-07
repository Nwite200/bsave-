<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\CustomerDocument;
use App\Models\CustomerKycRecord;
use App\Models\VerificationRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class IdentityVerificationService
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function mode(): string
    {
        return (string) config('identity.mode', 'sandbox');
    }

    public function assertEnabled(): void
    {
        if ($this->mode() === 'disabled') {
            abort(423, 'Identity verification is not enabled in this environment.');
        }
        if ($this->mode() !== 'sandbox') {
            abort(503, 'The live identity provider is not configured. Do not retry; contact support.');
        }
    }

    /**
     * Submit BVN, NIN and/or a face capture. In sandbox mode this validates the
     * format, fingerprints the numbers, stores the selfie privately and queues
     * manual review. It never claims a BVN/NIN lookup or biometric match.
     */
    public function submit(
        Customer $customer,
        array $data,
        ?UploadedFile $selfie = null,
        ?string $ip = null,
        ?string $userAgent = null,
    ): array {
        $this->assertEnabled();

        $bvn = isset($data['bvn']) ? trim((string) $data['bvn']) : null;
        $nin = isset($data['nin']) ? trim((string) $data['nin']) : null;

        if ($bvn === null && $nin === null && $selfie === null) {
            throw ValidationException::withMessages([
                'identity' => 'Provide a BVN, a NIN or a face capture to continue.',
            ]);
        }
        if ($bvn !== null && ! preg_match('/^\d{11}$/', $bvn)) {
            throw ValidationException::withMessages(['bvn' => 'Enter a valid 11-digit BVN.']);
        }
        if ($nin !== null && ! preg_match('/^\d{11}$/', $nin)) {
            throw ValidationException::withMessages(['nin' => 'Enter a valid 11-digit NIN.']);
        }

        $bvnFingerprint = $bvn ? $this->fingerprint($bvn) : null;
        $ninFingerprint = $nin ? $this->fingerprint($nin) : null;
        $this->assertNotLinked($customer, 'bvn_fingerprint', $bvnFingerprint, 'BVN');
        $this->assertNotLinked($customer, 'nin_fingerprint', $ninFingerprint, 'NIN');

        return DB::transaction(function () use ($customer, $bvn, $nin, $selfie, $bvnFingerprint, $ninFingerprint, $ip, $userAgent) {
            $kyc = CustomerKycRecord::firstOrCreate(
                ['customer_id' => $customer->id],
                ['overall_status' => 'not_started'],
            );

            $metadata = $kyc->metadata ?? [];
            $metadata['identity_mode'] = $this->mode();
            $metadata['identity_submitted_at'] = now()->toIso8601String();
            if ($ip) {
                $metadata['submitted_ip'] = $ip;
            }
            if ($userAgent) {
                $metadata['submitted_user_agent'] = Str::limit($userAgent, 200, '');
            }

            if ($bvn) {
                $kyc->bvn_last4 = substr($bvn, -4);
                $kyc->bvn_fingerprint = $bvnFingerprint;
                $kyc->bvn_status = $this->mode() === 'sandbox' ? 'sandbox_pending' : 'pending_provider';
                $this->recordCheck($customer, 'bvn', [
                    'last4' => substr($bvn, -4),
                    'mode' => $this->mode(),
                    'live_lookup' => false,
                ]);
            }

            if ($nin) {
                $kyc->nin_last4 = substr($nin, -4);
                $kyc->nin_fingerprint = $ninFingerprint;
                $kyc->nin_status = $this->mode() === 'sandbox' ? 'sandbox_pending' : 'pending_provider';
                $this->recordCheck($customer, 'nin', [
                    'last4' => substr($nin, -4),
                    'mode' => $this->mode(),
                    'live_lookup' => false,
                ]);
            }

            if ($selfie) {
                $path = $selfie->store('customer-documents/'.$customer->id, 'local');
                $document = CustomerDocument::create([
                    'customer_id' => $customer->id,
                    'type' => 'selfie',
                    'title' => 'Face capture (account opening)',
                    'path' => $path,
                    'original_name' => $selfie->getClientOriginalName(),
                    'mime_type' => $selfie->getClientMimeType(),
                    'size' => $selfie->getSize(),
                    'status' => 'pending',
                ]);
                if ($document) {
                    $kyc->liveness_status = $this->mode() === 'sandbox' ? 'sandbox_captured' : 'pending_provider';
                    $kyc->face_captured_at = now();
                    $metadata['face_document_id'] = $document->id;
                    $metadata['face_provider_match'] = false;
                }
                $this->recordCheck($customer, 'liveness', [
                    'document_id' => $document->id,
                    'mode' => $this->mode(),
                    'live_match' => false,
                ]);
            }

            $kyc->metadata = $metadata;
            $kyc->overall_status = 'pending';
            $kyc->document_status = 'pending';
            $kyc->save();

            if ($customer->kyc_status !== 'verified') {
                $customer->update(['kyc_status' => 'pending']);
            }

            $customer->consents()->create([
                'type' => 'identity_verification',
                'version' => '1.0',
                'granted' => true,
                'ip_address' => $ip,
                'user_agent' => $userAgent,
                'granted_at' => now(),
            ]);

            $this->audit->record(
                'identity.submitted',
                'Identity details submitted for '.($bvn ? 'BVN ' : '').($nin ? 'NIN ' : '').($selfie ? 'face capture' : ''),
                $kyc,
            );

            return $this->summary($customer->fresh());
        });
    }

    public function summary(Customer $customer): array
    {
        $kyc = $customer->kycRecord;

        return [
            'mode' => $this->mode(),
            'live_check_performed' => false,
            'customer_kyc_status' => $customer->kyc_status,
            'record' => $kyc ? [
                'bvn_last4' => $kyc->bvn_last4,
                'nin_last4' => $kyc->nin_last4,
                'bvn_status' => $kyc->bvn_status,
                'nin_status' => $kyc->nin_status,
                'liveness_status' => $kyc->liveness_status,
                'overall_status' => $kyc->overall_status,
                'face_captured_at' => $kyc->face_captured_at?->toIso8601String(),
                'verified_at' => $kyc->verified_at?->toIso8601String(),
            ] : null,
            'note' => $this->mode() === 'sandbox'
                ? 'Sandbox capture only. No live BVN/NIN lookup or biometric match was performed; the file is queued for review.'
                : 'Provider verification pending.',
        ];
    }

    private function recordCheck(Customer $customer, string $type, array $requestPayload): VerificationRequest
    {
        return VerificationRequest::updateOrCreate(
            ['customer_id' => $customer->id, 'type' => $type, 'status' => 'awaiting_provider'],
            [
                'reference' => 'VR-'.strtoupper(Str::random(12)),
                'request_payload' => $requestPayload,
                'response_payload' => [
                    'mode' => $this->mode(),
                    'verified' => false,
                    'note' => 'Sandbox capture. No live provider response.',
                ],
                'requested_at' => now(),
            ],
        );
    }

    private function assertNotLinked(Customer $customer, string $column, ?string $fingerprint, string $label): void
    {
        if (! $fingerprint) {
            return;
        }

        $exists = CustomerKycRecord::where($column, $fingerprint)
            ->where('customer_id', '!=', $customer->id)
            ->exists();

        if ($exists) {
            throw ValidationException::withMessages([
                strtolower($label) => "This {$label} is already linked to another account.",
            ]);
        }
    }

    private function fingerprint(string $value): string
    {
        return hash_hmac('sha256', $value, (string) config('app.key'));
    }
}
