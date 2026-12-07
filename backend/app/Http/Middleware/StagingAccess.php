<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Optional HTTP Basic Auth gate for the temporary Cloudflare staging tunnel.
 * It is a no-op outside the staging environment or when credentials are unset.
 * The real Laravel session, CSRF and permission checks still run afterwards.
 */
class StagingAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        // CORS preflight must reach HandleCors without credentials.
        if ($request->isMethod('OPTIONS')) {
            return $next($request);
        }

        $user = (string) env('STAGING_ACCESS_USER', '');
        $password = (string) env('STAGING_ACCESS_PASSWORD', '');

        if (! app()->environment('staging') || $user === '' || $password === '') {
            return $next($request);
        }

        $header = (string) $request->header('Authorization', '');
        if (! str_starts_with($header, 'Basic ')) {
            return response('Staging access requires authentication.', 401, ['WWW-Authenticate' => 'Basic realm="Budget S Bank QA"']);
        }

        $decoded = base64_decode(substr($header, 6), true);
        if ($decoded === false || ! str_contains($decoded, ':')) {
            return response('Invalid staging credentials.', 401, ['WWW-Authenticate' => 'Basic realm="Budget S Bank QA"']);
        }

        [$givenUser, $givenPassword] = explode(':', $decoded, 2);
        if (! hash_equals($user, $givenUser) || ! hash_equals($password, $givenPassword)) {
            return response('Invalid staging credentials.', 401, ['WWW-Authenticate' => 'Basic realm="Budget S Bank QA"']);
        }

        return $next($request);
    }
}
