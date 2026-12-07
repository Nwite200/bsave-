<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;

class CsrfTokenController extends Controller
{
    /**
     * Return the session-bound CSRF token for the bundled Capacitor client.
     * The endpoint exists only when cross-origin mobile auth is enabled.
     */
    public function __invoke(): JsonResponse
    {
        abort_unless((bool) config('app.mobile_cross_origin_auth'), 404);

        return response()->json(['token' => csrf_token()]);
    }
}
