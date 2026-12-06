<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminAuditController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = AuditLog::with('user:id,name,email,role_id')->latest();

        if ($request->filled('action')) {
            $query->where('action', 'ilike', '%'.$request->string('action').'%');
        }
        if ($request->filled('user_id')) {
            $query->where('user_id', $request->integer('user_id'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('created_at', '>=', $request->date('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('created_at', '<=', $request->date('date_to'));
        }
        if ($search = trim($request->string('search')->toString())) {
            $query->where(fn ($q) => $q->where('description', 'ilike', "%{$search}%")
                ->orWhere('action', 'ilike', "%{$search}%"));
        }

        return response()->json([
            'logs' => $query->paginate($request->integer('per_page', 25))->withQueryString(),
            'actions' => AuditLog::distinct()->orderBy('action')->pluck('action'),
        ]);
    }
}
