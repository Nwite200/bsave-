<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Guarantor;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminGuarantorController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $query = Guarantor::with(['customer:id,reference,first_name,last_name,phone'])->latest();
        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        return response()->json([
            'data' => $query->paginate($request->integer('per_page', 20)),
            'summary' => [
                'total' => Guarantor::count(),
                'pending' => Guarantor::where('status', 'pending')->count(),
                'verified' => Guarantor::where('status', 'verified')->count(),
            ],
        ]);
    }

    public function review(Request $request, Guarantor $guarantor): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', 'in:verified,rejected'],
            'verification_notes' => ['required_if:status,rejected', 'nullable', 'string', 'max:1000'],
        ]);

        $guarantor->update([
            'status' => $data['status'],
            'verification_notes' => $data['verification_notes'] ?? null,
            'verified_by' => $request->user()->id,
        ]);
        $this->audit->record('guarantor.reviewed', "Guarantor {$guarantor->full_name} {$data['status']}", $guarantor);

        return response()->json(['message' => 'Guarantor review saved.', 'data' => $guarantor->fresh()]);
    }
}
