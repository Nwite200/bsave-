<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AjoGroup;
use App\Services\AjoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminAjoController extends Controller
{
    public function __construct(private readonly AjoService $ajo) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->ajo->adminList($request->query('status'))]);
    }

    public function approve(Request $request, AjoGroup $group): JsonResponse
    {
        $updated = $this->ajo->approve($group, (int) $request->user()->id);
        return response()->json(['message' => 'Ajo group approved and schedule created.', 'data' => $this->ajo->present($updated)]);
    }

    public function reject(Request $request, AjoGroup $group): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:300']]);
        $updated = $this->ajo->reject($group, $data['reason']);
        return response()->json(['message' => 'Ajo group rejected.', 'data' => $this->ajo->present($updated)]);
    }
}
