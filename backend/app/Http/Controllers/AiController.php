<?php

namespace App\Http\Controllers;

use App\Models\AiConversation;
use App\Services\Ai\AssistantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AiController extends Controller
{
    public function __construct(private readonly AssistantService $assistant) {}

    public function chat(Request $request): JsonResponse
    {
        $data = $request->validate([
            'message' => ['required', 'string', 'min:1', 'max:2000'],
            'session_token' => ['nullable', 'string', 'max:64'],
            'mode' => ['nullable', 'in:public,customer,admin'],
            'page' => ['nullable', 'string', 'max:200'],
        ]);

        $mode = $data['mode'] ?? null;
        if ($mode === 'admin' && ! $request->user()?->canAccessAdmin()) {
            $mode = $request->user()?->isCustomer() ? 'customer' : 'public';
        }
        if ($mode === 'customer' && ! $request->user()?->customer) {
            $mode = 'public';
        }

        $result = $this->assistant->chat($request->user(), $data['message'], $data['session_token'] ?? null, $mode, $data['page'] ?? null);

        return response()->json($result);
    }

    public function greeting(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mode' => ['nullable', 'in:public,customer,admin'],
            'page' => ['nullable', 'string', 'max:200'],
            'returning' => ['nullable', 'in:0,1,true,false'],
        ]);
        $mode = $data['mode'] ?? null;
        if ($mode === 'admin' && ! $request->user()?->canAccessAdmin()) {
            $mode = $request->user()?->isCustomer() ? 'customer' : 'public';
        }
        if ($mode === 'customer' && ! $request->user()?->customer) {
            $mode = 'public';
        }

        return response()->json($this->assistant->greeting(
            $request->user(),
            $mode ?: 'public',
            $data['page'] ?? null,
            filter_var($data['returning'] ?? false, FILTER_VALIDATE_BOOLEAN),
        ));
    }

    public function history(Request $request, string $token): JsonResponse
    {
        $conversation = AiConversation::where('session_token', $token)->firstOrFail();
        $isOwner = $conversation->user_id === null
            ? $request->user() === null
            : $request->user()?->id === $conversation->user_id;
        abort_unless($isOwner, 404);

        return response()->json([
            'data' => [
                'id' => $conversation->id,
                'mode' => $conversation->mode,
                'messages' => $conversation->messages()->orderBy('id')->get()->map(fn ($m) => [
                    'id' => $m->id, 'role' => $m->role, 'content' => $m->content, 'intent' => $m->intent, 'created_at' => $m->created_at,
                ]),
            ],
        ]);
    }
}
