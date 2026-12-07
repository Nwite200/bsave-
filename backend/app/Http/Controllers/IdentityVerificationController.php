<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use App\Services\IdentityVerificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class IdentityVerificationController extends Controller
{
    public function __construct(private readonly IdentityVerificationService $identity) {}

    public function status(Request $request): JsonResponse
    {
        $customer = $this->customer($request)->load(['kycRecord', 'documents', 'verifications']);
        $summary = $this->identity->summary($customer);

        return response()->json([
            'data' => $summary + [
                'documents' => $customer->documents()->latest()->get()->makeHidden('path'),
                'checks' => $customer->verifications()->latest()->get(),
            ],
        ]);
    }

    public function submit(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'bvn' => ['nullable', 'digits:11'],
            'nin' => ['nullable', 'digits:11'],
            'declare_accurate' => ['accepted'],
            'consent_verification' => ['accepted'],
        ]);

        if (empty($data['bvn']) && empty($data['nin'])) {
            throw ValidationException::withMessages(['bvn' => 'Provide a BVN or a NIN.']);
        }

        $summary = $this->identity->submit(
            $customer,
            ['bvn' => $data['bvn'] ?? null, 'nin' => $data['nin'] ?? null],
            null,
            $request->ip(),
            (string) $request->userAgent(),
        );

        return response()->json([
            'message' => 'Identity details received and queued for review. No live BVN/NIN lookup was performed in sandbox mode.',
            'data' => $summary,
        ], 202);
    }

    public function face(Request $request): JsonResponse
    {
        $customer = $this->customer($request);
        $data = $request->validate([
            'selfie' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png', 'max:'.config('identity.limits.selfie_kb', 5120)],
            'consent_biometric' => ['accepted'],
        ]);

        $summary = $this->identity->submit(
            $customer,
            [],
            $data['selfie'],
            $request->ip(),
            (string) $request->userAgent(),
        );

        return response()->json([
            'message' => 'Face capture stored privately and queued for review. No live biometric match was performed in sandbox mode.',
            'data' => $summary,
        ], 202);
    }

    private function customer(Request $request): Customer
    {
        return $request->user()->customer;
    }
}
