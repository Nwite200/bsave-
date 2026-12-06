<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureCustomer
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()?->customer) {
            abort(403, 'A customer profile is required.');
        }

        if ($request->user()->customer->is_blacklisted) {
            abort(403, 'This account is restricted. Please contact support.');
        }

        return $next($request);
    }
}
