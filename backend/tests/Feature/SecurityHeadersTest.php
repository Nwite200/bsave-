<?php

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeaders;
use Illuminate\Http\Request;
use Tests\TestCase;

class SecurityHeadersTest extends TestCase
{
    public function test_baseline_security_headers_are_applied_to_api_responses(): void
    {
        $response = $this->getJson('/api/route-that-does-not-exist');

        $response->assertNotFound();
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('X-Frame-Options', 'SAMEORIGIN');
        $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->assertHeader('X-Permitted-Cross-Domain-Policies', 'none');
        $response->assertHeader('Cross-Origin-Opener-Policy', 'same-origin');
        $response->assertHeader('Cross-Origin-Resource-Policy', 'same-origin');
        $response->assertHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    }

    public function test_https_production_responses_receive_hsts_and_a_restrictive_csp(): void
    {
        $originalEnvironment = $this->app->environment();
        $this->app['env'] = 'production';

        try {
            $request = Request::create('https://budgets.ng/api/public/config', 'GET');
            $response = (new SecurityHeaders)->handle($request, fn () => response()->json(['ok' => true]));

            $this->assertSame(
                'max-age=31536000; includeSubDomains',
                $response->headers->get('Strict-Transport-Security'),
            );

            $csp = (string) $response->headers->get('Content-Security-Policy');
            $this->assertStringContainsString("default-src 'self'", $csp);
            $this->assertStringContainsString("object-src 'none'", $csp);
            $this->assertStringContainsString("frame-ancestors 'self'", $csp);
            $this->assertStringContainsString("connect-src 'self' wss:", $csp);
        } finally {
            $this->app['env'] = $originalEnvironment;
        }
    }

    public function test_plain_http_responses_do_not_receive_hsts(): void
    {
        $request = Request::create('http://localhost/api/public/config', 'GET');
        $response = (new SecurityHeaders)->handle($request, fn () => response()->json(['ok' => true]));

        $this->assertFalse($response->headers->has('Strict-Transport-Security'));
    }
}
