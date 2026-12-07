<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminLeadController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $query = Lead::query()->with(['assignee:id,name,email', 'conversation:id,session_token,mode']);

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }
        if ($request->filled('interest_type')) {
            $query->where('interest_type', $request->string('interest_type'));
        }
        if ($search = trim($request->string('search')->toString())) {
            $query->where(fn ($q) => $q->where('reference', 'ilike', "%{$search}%")
                ->orWhere('name', 'ilike', "%{$search}%")
                ->orWhere('phone', 'ilike', "%{$search}%")
                ->orWhere('email', 'ilike', "%{$search}%"));
        }

        $staff = User::whereHas('role', fn ($q) => $q->where('slug', '!=', 'customer'))->orderBy('name')->get(['id', 'name', 'role_id']);

        return response()->json([
            'leads' => $query->latest()->paginate($request->integer('per_page', 20))->withQueryString(),
            'summary' => [
                'new' => Lead::where('status', 'new')->count(),
                'contacted' => Lead::where('status', 'contacted')->count(),
                'qualified' => Lead::where('status', 'qualified')->count(),
                'converted' => Lead::where('status', 'converted')->count(),
                'today' => Lead::whereDate('created_at', today())->count(),
            ],
            'staff' => $staff,
        ]);
    }

    public function update(Request $request, Lead $lead): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', 'in:new,contacted,qualified,converted,closed'],
            'assigned_to' => ['nullable', 'exists:users,id'],
            'summary' => ['nullable', 'string', 'max:2000'],
        ]);

        if (! empty($data['assigned_to'])) {
            $user = User::findOrFail($data['assigned_to']);
            abort_if($user->isCustomer(), 422, 'Leads must be assigned to a staff member.');
        }

        $old = $lead->only(array_keys($data));
        $lead->update($data);
        $this->audit->record('lead.updated', "Lead {$lead->reference} updated", $lead, $old, $data);

        return response()->json(['message' => 'Lead updated.', 'data' => $lead->fresh()->load('assignee:id,name')]);
    }
}
