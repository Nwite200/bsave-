<?php

namespace Tests\Feature;

use App\Models\Lead;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AiAssistantTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_public_greeting_introduces_sandra_and_current_page(): void
    {
        $this->getJson('/api/ai/greeting?mode=public&page=/savings-goals')
            ->assertOk()
            ->assertJsonPath('agent.name', 'Sandra')
            ->assertJsonPath('mode', 'public')
            ->assertJsonPath('page', 'Savings & Goals')
            ->assertJsonFragment(['greeting_frequency' => 'once_per_session']);
    }

    public function test_admin_greeting_uses_actual_counts_and_permissions(): void
    {
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();

        $this->actingAs($admin)->getJson('/api/ai/greeting?mode=admin&page=/admin')
            ->assertOk()
            ->assertJsonPath('mode', 'admin')
            ->assertJsonPath('role', 'Super Administrator')
            ->assertJsonStructure(['insights' => [['label', 'value', 'link']], 'suggestions']);
    }

    public function test_customer_greeting_is_personalised(): void
    {
        $customer = User::where('email', 'customer@budgets.ng')->firstOrFail();

        $this->actingAs($customer)->getJson('/api/ai/greeting?mode=customer&page=/portal')
            ->assertOk()
            ->assertJsonPath('role', 'Customer')
            ->assertJsonFragment(['mode' => 'customer']);
    }

    public function test_public_ai_collects_a_consented_lead_without_sensitive_data(): void
    {
        $token = null;
        $messages = [
            "I'm interested in a business loan",
            'Ada Obi',
            '08030001111',
            'ada@example.com',
            'business loan',
            'WhatsApp',
            'yes, I consent',
        ];

        foreach ($messages as $message) {
            $response = $this->postJson('/api/ai/chat', [
                'message' => $message,
                'mode' => 'public',
                'page' => '/loans/business',
                'session_token' => $token,
            ])->assertOk();
            $token = $response->json('session_token');
        }

        $this->assertDatabaseHas('leads', [
            'name' => 'Ada Obi',
            'phone' => '08030001111',
            'email' => 'ada@example.com',
            'interest_type' => 'business_loan',
            'preferred_contact' => 'whatsapp',
            'consent' => true,
            'source_page' => '/loans/business',
            'status' => 'new',
        ]);
        $this->assertSame(1, Lead::count());
        $this->assertDatabaseHas('ai_action_logs', ['action' => 'capture_lead', 'status' => 'executed']);
    }

    public function test_sensitive_identity_values_are_refused(): void
    {
        $this->postJson('/api/ai/chat', [
            'message' => 'My BVN is 12345678901 and NIN is 98765432101',
            'mode' => 'public',
        ])->assertOk()->assertJsonPath('intent', 'sensitive_data')->assertJsonMissing(['data.reference']);
    }
}
