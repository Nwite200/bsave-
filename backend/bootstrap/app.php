<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->api(prepend: [\App\Http\Middleware\EnsureStatefulApi::class]);
        if (env('APP_ENV') === 'staging') {
            $middleware->trustProxies(at: '*');
        }
        // WebAuthn ceremonies replace CSRF with a signed, session-bound ceremony token.
        $middleware->validateCsrfTokens(except: ['api/auth/webauthn/*', 'api/webhooks/alatpay']);
        $middleware->append(\App\Http\Middleware\SecurityHeaders::class);
        $middleware->append(\App\Http\Middleware\StagingAccess::class);
        $middleware->alias([
            'permission' => \App\Http\Middleware\EnsurePermission::class,
            'admin' => \App\Http\Middleware\EnsureAdminAccess::class,
            'customer' => \App\Http\Middleware\EnsureCustomer::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
