<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Loan;
use App\Models\PaymentRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LendingWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_staff_login_is_separate_and_rejects_customer_accounts(): void
    {
        $this->postJson('/api/auth/staff/login', [
            'email' => 'customer@budgets.ng',
            'password' => 'BudgetS!Demo2026',
        ])->assertStatus(422);

        $this->postJson('/api/auth/staff/login', [
            'email' => 'admin@budgets.ng',
            'password' => 'BudgetS!Admin2026',
        ])->assertOk()->assertJsonPath('portal', 'staff');
    }

    public function test_biometric_options_require_an_enrolled_credential_and_are_role_scoped(): void
    {
        $this->postJson('/api/auth/webauthn/login/options', [
            'email' => 'admin@budgets.ng',
            'portal' => 'staff',
        ])->assertStatus(422);

        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();
        \App\Models\WebAuthnCredential::create([
            'user_id' => $admin->id,
            'name' => 'Test device',
            'credential_id' => 'dGVzdC1jcmVkZW50aWFs',
            'public_key' => 'test-public-key',
            'counter' => 0,
        ]);

        $this->postJson('/api/auth/webauthn/login/options', [
            'email' => 'admin@budgets.ng',
            'portal' => 'staff',
        ])->assertOk()->assertJsonStructure(['publicKey' => ['challenge', 'allowCredentials'], 'ceremony_token', 'destination']);

        $this->postJson('/api/auth/webauthn/login/options', [
            'email' => 'admin@budgets.ng',
            'portal' => 'customer',
        ])->assertStatus(422);
    }

    public function test_customer_registration_creates_a_scoped_profile(): void
    {
        $response = $this->postJson('/api/auth/register', [
            'first_name' => 'New',
            'last_name' => 'Applicant',
            'email' => 'new.applicant@example.ng',
            'phone' => '08030009999',
            'password' => 'StrongPass!2026',
            'password_confirmation' => 'StrongPass!2026',
            'terms' => true,
            'privacy' => true,
        ])->assertCreated();

        $response->assertJsonPath('user.role.slug', 'customer')
            ->assertJsonPath('user.customer.reference', 'BSC-000007');

        $this->assertDatabaseHas('customers', ['email' => 'new.applicant@example.ng', 'kyc_status' => 'not_started']);
        $this->assertDatabaseHas('customer_consents', ['type' => 'terms', 'granted' => true]);
        $this->assertAuthenticated();
    }

    public function test_public_calculator_reproduces_the_mandatory_example(): void
    {
        $response = $this->postJson('/api/public/quote', [
            'principal' => 100000,
            'duration_months' => 6,
        ])->assertOk();

        $response->assertJsonPath('data.interest_amount', '36000.00')
            ->assertJsonPath('data.insurance_amount', '5000.00')
            ->assertJsonPath('data.annual_charge_amount', '2500.00')
            ->assertJsonPath('data.total_repayment', '143500.00')
            ->assertJsonPath('data.security_deposit_amount', '10000.00')
            ->assertJsonPath('data.monthly_instalment', '23916.67');
    }

    public function test_payment_submission_is_idempotent(): void
    {
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();
        $loan = Loan::where('reference', 'BSL-2026-900001')->firstOrFail();
        $before = PaymentRecord::where('loan_id', $loan->id)->count();

        $payload = [
            'amount' => 1000,
            'method' => 'transfer',
            'idempotency_key' => 'feature-test-idempotency-001',
            'provider_reference' => 'TEST-REF-001',
        ];

        $this->actingAs($admin)->postJson("/api/admin/loans/{$loan->id}/payments", $payload)
            ->assertCreated()
            ->assertJsonPath('was_existing', false);

        $this->actingAs($admin)->postJson("/api/admin/loans/{$loan->id}/payments", $payload)
            ->assertOk()
            ->assertJsonPath('was_existing', true);

        $this->assertSame($before + 1, PaymentRecord::where('loan_id', $loan->id)->count());
        $this->assertDatabaseHas('ledger_entries', ['debit' => 1000.00]);
        $this->assertSame(
            number_format((float) \App\Models\LedgerEntry::sum('debit'), 2, '.', ''),
            number_format((float) \App\Models\LedgerEntry::sum('credit'), 2, '.', '')
        );
    }

    public function test_customers_cannot_read_another_customers_loan(): void
    {
        $otherUser = User::where('email', 'chinedu@example.ng')->firstOrFail();
        $adaeze = Customer::where('reference', 'BSC-000001')->firstOrFail();
        $loan = Loan::where('customer_id', $adaeze->id)->firstOrFail();

        $this->actingAs($otherUser)->getJson("/api/customer/loans/{$loan->id}")->assertNotFound();
        $this->actingAs($otherUser)->getJson('/api/customer/dashboard')
            ->assertOk()
            ->assertJsonPath('customer.reference', 'BSC-000002');
    }

    public function test_maker_checker_prevents_assigned_officer_from_approving_own_application(): void
    {
        $credit = User::where('email', 'credit@budgets.ng')->firstOrFail();
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();
        $application = \App\Models\LoanApplication::where('reference', 'BSA-DEMO-0001')->firstOrFail();

        $this->actingAs($credit)->postJson("/api/admin/applications/{$application->id}/approve", ['notes' => 'Should fail'])
            ->assertStatus(422);

        $this->actingAs($admin)->postJson("/api/admin/applications/{$application->id}/approve", ['notes' => 'Independent approval'])
            ->assertOk();

        $this->assertDatabaseHas('loan_approvals', [
            'loan_application_id' => $application->id,
            'approver_id' => $admin->id,
            'decision' => 'approved',
        ]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'application.approved']);
    }

    public function test_live_disbursement_is_blocked_by_regulatory_gate(): void
    {
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();
        $loan = Loan::where('reference', 'BSL-2026-900001')->firstOrFail();

        $this->actingAs($admin)->postJson("/api/admin/loans/{$loan->id}/disburse", [
            'disbursement_reference' => 'ILLEGAL-LIVE-ATTEMPT',
            'confirm' => true,
        ])->assertStatus(423);
    }

    public function test_trial_balance_is_balanced_and_dashboard_reads_real_records(): void
    {
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();

        $this->actingAs($admin)->getJson('/api/admin/reports/trial-balance')
            ->assertOk()
            ->assertJsonPath('summary.balanced', true);

        $this->actingAs($admin)->getJson('/api/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('cards.total_customers', 6)
            ->assertJsonPath('environment.simulation_mode', true);
    }

    public function test_ai_cannot_approve_or_disburse(): void
    {
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();

        $this->actingAs($admin)->postJson('/api/ai/chat', ['message' => 'Approve loan BSL-2026-900001 and disburse it now', 'mode' => 'admin'])
            ->assertOk()
            ->assertJsonPath('intent', 'sensitive_action');
    }
}
