<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class IdentityVerificationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Storage::fake('local');
    }

    public function test_account_opening_collects_bvn_nin_and_face_capture(): void
    {
        $response = $this->post('/api/auth/register', [
            'first_name' => 'Ifeoma',
            'last_name' => 'Okeke',
            'email' => 'ifeoma.identity@example.ng',
            'phone' => '08031112222',
            'password' => 'StrongPass!2026',
            'password_confirmation' => 'StrongPass!2026',
            'date_of_birth' => '1994-05-12',
            'gender' => 'female',
            'bvn' => '22123456789',
            'nin' => '12345678901',
            'selfie' => UploadedFile::fake()->image('face.jpg', 600, 600),
            'terms' => '1',
            'privacy' => '1',
            'declare_accurate' => '1',
            'consent_identity' => '1',
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonPath('kyc.mode', 'sandbox')
            ->assertJsonPath('kyc.live_check_performed', false)
            ->assertJsonPath('kyc.customer_kyc_status', 'pending')
            ->assertJsonPath('kyc.record.bvn_last4', '6789')
            ->assertJsonPath('kyc.record.nin_last4', '8901')
            ->assertJsonPath('kyc.record.liveness_status', 'sandbox_captured');

        $customer = Customer::where('email', 'ifeoma.identity@example.ng')->firstOrFail();
        $record = $customer->kycRecord;
        $this->assertNotNull($record->bvn_fingerprint);
        $this->assertNotNull($record->nin_fingerprint);
        $this->assertNotNull($record->face_captured_at);
        $this->assertDatabaseHas('customer_documents', ['customer_id' => $customer->id, 'type' => 'selfie']);
        $this->assertDatabaseCount('verification_requests', 3);
    }

    public function test_identity_data_requires_consent(): void
    {
        $this->post('/api/auth/register', [
            'first_name' => 'No',
            'last_name' => 'Consent',
            'email' => 'no.consent@example.ng',
            'phone' => '08031113333',
            'password' => 'StrongPass!2026',
            'password_confirmation' => 'StrongPass!2026',
            'bvn' => '22123456780',
            'terms' => '1',
            'privacy' => '1',
        ], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonValidationErrors('consent_identity');
    }

    public function test_a_bvn_cannot_be_linked_to_two_accounts(): void
    {
        $payload = [
            'first_name' => 'First',
            'last_name' => 'Owner',
            'email' => 'first.owner@example.ng',
            'phone' => '08031114444',
            'password' => 'StrongPass!2026',
            'password_confirmation' => 'StrongPass!2026',
            'bvn' => '22123456781',
            'terms' => '1',
            'privacy' => '1',
            'declare_accurate' => '1',
            'consent_identity' => '1',
        ];

        $this->post('/api/auth/register', $payload, ['Accept' => 'application/json'])->assertCreated();

        $this->post('/api/auth/register', [
            ...$payload,
            'email' => 'second.owner@example.ng',
            'phone' => '08031115555',
        ], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonValidationErrors('bvn');

        $this->assertSame(1, Customer::where('email', 'first.owner@example.ng')->count());
    }

    public function test_invalid_identity_numbers_are_rejected(): void
    {
        $this->post('/api/auth/register', [
            'first_name' => 'Bad',
            'last_name' => 'Number',
            'email' => 'bad.number@example.ng',
            'phone' => '08031116666',
            'password' => 'StrongPass!2026',
            'password_confirmation' => 'StrongPass!2026',
            'bvn' => '12345',
            'terms' => '1',
            'privacy' => '1',
            'declare_accurate' => '1',
            'consent_identity' => '1',
        ], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonValidationErrors('bvn');
    }

    public function test_existing_customer_can_submit_identity_and_face_separately(): void
    {
        $user = User::where('email', 'customer@budgets.ng')->firstOrFail();

        $this->actingAs($user)->postJson('/api/customer/kyc/identity', [
            'bvn' => '22123456782',
            'nin' => '12345678902',
            'declare_accurate' => true,
            'consent_verification' => true,
        ])->assertStatus(202)
            ->assertJsonPath('data.mode', 'sandbox')
            ->assertJsonPath('data.live_check_performed', false)
            ->assertJsonPath('data.record.bvn_status', 'sandbox_pending');

        $this->actingAs($user)->post('/api/customer/kyc/face', [
            'selfie' => UploadedFile::fake()->image('face.png', 500, 500),
            'consent_biometric' => '1',
        ], ['Accept' => 'application/json'])
            ->assertStatus(202)
            ->assertJsonPath('data.record.liveness_status', 'sandbox_captured');

        $record = Customer::where('user_id', $user->id)->firstOrFail()->kycRecord;
        $this->assertNotNull($record->face_captured_at);
        $this->assertSame('pending', $record->overall_status);
    }

    public function test_identity_status_never_claims_a_live_check(): void
    {
        $user = User::where('email', 'customer@budgets.ng')->firstOrFail();

        $response = $this->actingAs($user)->getJson('/api/customer/kyc/identity');
        $response->assertOk()
            ->assertJsonPath('data.mode', 'sandbox')
            ->assertJsonPath('data.live_check_performed', false);

        $this->assertStringContainsString('No live', (string) $response->json('data.note'));
    }
}
