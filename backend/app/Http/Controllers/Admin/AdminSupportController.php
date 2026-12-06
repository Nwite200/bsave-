<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Complaint;
use App\Models\ContactMessage;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminSupportController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
    ) {}

    public function index(): JsonResponse
    {
        return response()->json([
            'complaints' => Complaint::with('customer:id,reference,first_name,last_name')->latest()->paginate(20),
            'messages' => ContactMessage::latest()->limit(20)->get(),
            'summary' => [
                'open_complaints' => Complaint::whereIn('status', ['open', 'in_review'])->count(),
                'new_messages' => ContactMessage::where('status', 'new')->count(),
                'resolved' => Complaint::where('status', 'resolved')->count(),
            ],
        ]);
    }

    public function updateComplaint(Request $request, Complaint $complaint): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', 'in:open,in_review,resolved,closed'],
            'resolution' => ['required_if:status,resolved,closed', 'nullable', 'string', 'max:3000'],
            'priority' => ['nullable', 'in:low,normal,high,urgent'],
        ]);

        $complaint->update(array_merge($data, [
            'resolved_by' => in_array($data['status'], ['resolved', 'closed'], true) ? $request->user()->id : null,
            'resolved_at' => in_array($data['status'], ['resolved', 'closed'], true) ? now() : null,
        ]));

        if ($complaint->customer) {
            $this->notifications->inApp($complaint->customer, 'Complaint update', "Complaint {$complaint->reference} is now {$data['status']}.", 'complaint');
        }
        $this->audit->record('complaint.updated', "Complaint {$complaint->reference} updated", $complaint);

        return response()->json(['message' => 'Complaint updated.', 'data' => $complaint->fresh()]);
    }

    public function markMessage(Request $request, ContactMessage $message): JsonResponse
    {
        $message->update(['status' => $request->validate(['status' => ['required', 'in:new,read,responded']])['status']]);

        return response()->json(['data' => $message->fresh()]);
    }
}
