<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AdminStaffController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        return response()->json([
            'staff' => User::with(['role:id,slug,name', 'branch:id,name,code'])
                ->whereHas('role', fn ($q) => $q->where('slug', '!=', 'customer'))
                ->orderBy('name')->get(),
            'roles' => Role::with('permissions:id,slug,name,group_name')->orderBy('name')->get(),
            'permissions' => Permission::orderBy('group_name')->orderBy('name')->get(),
            'branches' => Branch::orderBy('name')->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:150', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:20', 'unique:users,phone'],
            'role_id' => ['required', 'exists:roles,id'],
            'branch_id' => ['nullable', 'exists:branches,id'],
            'password' => ['required', 'string', 'min:12'],
            'staff_code' => ['nullable', 'string', 'max:40', 'unique:users,staff_code'],
            'two_factor_enabled' => ['boolean'],
        ]);

        $role = Role::findOrFail($data['role_id']);
        abort_if($role->slug === 'customer', 422, 'Use customer registration for customer accounts.');

        $user = User::create(array_merge($data, ['status' => 'active', 'email_verified_at' => now()]));
        $this->audit->record('staff.created', "Staff account {$user->email} created", $user, [], ['role' => $role->slug]);

        return response()->json(['message' => 'Staff account created.', 'data' => $user->load('role', 'branch')], 201);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        abort_if($user->isCustomer(), 404);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'email' => ['sometimes', 'email', 'max:150', Rule::unique('users', 'email')->ignore($user->id)],
            'phone' => ['nullable', 'string', 'max:20', Rule::unique('users', 'phone')->ignore($user->id)],
            'role_id' => ['sometimes', 'exists:roles,id'],
            'branch_id' => ['nullable', 'exists:branches,id'],
            'status' => ['sometimes', 'in:active,suspended'],
            'two_factor_enabled' => ['boolean'],
            'password' => ['nullable', 'string', 'min:12'],
        ]);

        if (isset($data['role_id'])) {
            $role = Role::findOrFail($data['role_id']);
            abort_if($role->slug === 'customer', 422, 'A staff member cannot be assigned the customer role.');
            if ($user->id === auth()->id() && $user->role?->slug === 'super_admin' && $role->slug !== 'super_admin') {
                abort(422, 'You cannot remove your own super administrator role.');
            }
        }
        if (($data['status'] ?? null) === 'suspended' && $user->id === auth()->id()) {
            abort(422, 'You cannot suspend your own account.');
        }

        $old = $user->only(array_keys($data));
        $user->update($data);
        $this->audit->record('staff.updated', "Staff account {$user->email} updated", $user, $old, array_diff_key($data, ['password' => true]));

        return response()->json(['message' => 'Staff account updated.', 'data' => $user->fresh()->load('role', 'branch')]);
    }

    public function updateRolePermissions(Request $request, Role $role): JsonResponse
    {
        abort_if($role->slug === 'customer', 422, 'Customer permissions are fixed.');
        $data = $request->validate([
            'permissions' => ['required', 'array'],
            'permissions.*' => ['exists:permissions,id'],
        ]);

        DB::transaction(fn () => $role->permissions()->sync($data['permissions']));
        $this->audit->record('role.permissions_updated', "Permissions updated for {$role->name}", $role);

        return response()->json(['message' => 'Role permissions updated.', 'data' => $role->fresh()->load('permissions')]);
    }

    public function storeBranch(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'code' => ['required', 'string', 'max:20', 'unique:branches,code'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
        ]);
        $branch = Branch::create($data);
        $this->audit->record('branch.created', "Branch {$branch->name} created", $branch);

        return response()->json(['data' => $branch], 201);
    }

    public function updateBranch(Request $request, Branch $branch): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'is_active' => ['boolean'],
        ]);
        $branch->update($data);

        return response()->json(['data' => $branch->fresh()]);
    }
}
