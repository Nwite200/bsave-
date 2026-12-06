<?php

namespace App\Http\Controllers;

use App\Models\Complaint;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ComplaintController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $request->user()->customer->complaints()->latest()->paginate(15),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        $data = $request->validate([
            'category' => ['required', 'string', 'max:60'],
            'subject' => ['required', 'string', 'max:160'],
            'description' => ['required', 'string', 'min:20', 'max:5000'],
        ]);

        $complaint = $customer->complaints()->create(array_merge($data, [
            'reference' => Complaint::nextReference(),
            'name' => $customer->full_name,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'status' => 'open',
        ]));
        $this->audit->record('complaint.created', "Complaint {$complaint->reference} logged", $complaint);

        return response()->json([
            'message' => 'Complaint logged. Keep your reference for follow-up.',
            'data' => $complaint,
        ], 201);
    }
}
