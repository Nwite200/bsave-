<?php

namespace App\Http\Middleware;

use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

/**
 * Sanctum normally forces SameSite=Lax on stateful API cookies. The bundled
 * Capacitor QA app runs at https://localhost while the staging API is on a
 * different HTTPS host, so staging explicitly opts into SameSite=None.
 * Same-origin web requests keep Sanctum's default Lax behaviour.
 */
class EnsureStatefulApi extends EnsureFrontendRequestsAreStateful
{
    protected function configureSecureCookieSessions()
    {
        config([
            'session.http_only' => true,
            'session.same_site' => config('app.mobile_cross_origin_auth') ? 'none' : 'lax',
        ]);
    }
}
