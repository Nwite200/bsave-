<?php

namespace Tests\Feature;

use Tests\TestCase;

class CrossOriginAuthTest extends TestCase
{
    public function test_csrf_token_endpoint_is_disabled_by_default(): void
    {
        config(['app.mobile_cross_origin_auth' => false]);

        $this->getJson('/api/csrf-token')->assertNotFound();
    }

    public function test_csrf_token_endpoint_returns_a_session_token_for_the_bundled_app_origin(): void
    {
        config([
            'app.mobile_cross_origin_auth' => true,
            'sanctum.stateful' => ['localhost'],
        ]);

        $response = $this->withHeader('Origin', 'https://localhost')->getJson('/api/csrf-token');

        $response->assertOk()->assertJsonStructure(['token']);
        $this->assertNotEmpty($response->json('token'));
    }
}
