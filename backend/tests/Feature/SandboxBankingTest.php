<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\SandboxAccount;
use App\Services\BankLedgerService;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class SandboxBankingTest extends TestCase
{
    use RefreshDatabase;

    private User $customerUser;

    private User $recipientUser;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $this->customerUser = User::where('email', 'customer@budgets.ng')->firstOrFail();
        $this->recipientUser = User::where('email', 'chinedu@example.ng')->firstOrFail();
    }

    public function test_dashboard_creates_a_labelled_sandbox_account(): void
    {
        $response = $this->actingAs($this->customerUser)->getJson('/api/customer/banking');

        $response->assertOk()
            ->assertJsonPath('data.mode', 'sandbox')
            ->assertJsonPath('data.account.is_sandbox', true)
            ->assertJsonPath('data.account.ledger_balance', '0.00');

        $this->assertStringStartsWith('SBX', $response->json('data.account.account_number'));
    }

    public function test_deposit_is_idempotent_and_credits_once(): void
    {
        $key = 'test-deposit-'.Str::uuid();

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 25000,
            'idempotency_key' => $key,
        ])->assertCreated()->assertJsonPath('data.account.ledger_balance', '25000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 25000,
            'idempotency_key' => $key,
        ])->assertOk();

        $balance = $this->actingAs($this->customerUser)->getJson('/api/customer/banking')
            ->json('data.account.ledger_balance');
        $this->assertSame('25000.00', $balance);
    }

    public function test_withdrawal_rejects_insufficient_funds(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 5000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'withdraw-'.Str::uuid(),
        ])->assertStatus(422)->assertJsonValidationErrors('amount');
    }

    public function test_transfer_moves_funds_between_two_sandbox_accounts(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 10000,
            'idempotency_key' => 'fund-'.Str::uuid(),
        ])->assertCreated();

        $recipientNumber = $this->actingAs($this->recipientUser)->getJson('/api/customer/banking')
            ->json('data.account.account_number');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/transfer', [
            'account_number' => $recipientNumber,
            'amount' => 4000,
            'idempotency_key' => 'transfer-'.Str::uuid(),
            'save_beneficiary' => true,
        ])->assertCreated()->assertJsonPath('data.account.ledger_balance', '6000.00');

        $recipientBalance = $this->actingAs($this->recipientUser)->getJson('/api/customer/banking')
            ->json('data.account.ledger_balance');
        $this->assertSame('4000.00', $recipientBalance);

        $this->actingAs($this->customerUser)->getJson('/api/customer/banking/beneficiaries')
            ->assertOk()
            ->assertJsonPath('data.0.account_number', $recipientNumber);
    }

    public function test_savings_goal_can_be_funded_and_withdrawn_from_the_sandbox_wallet(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 30000,
            'idempotency_key' => 'savings-fund-'.Str::uuid(),
        ])->assertCreated();

        $goal = Customer::where('user_id', $this->customerUser->id)->firstOrFail()->savingsGoals()->firstOrFail();

        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$goal->id}/fund", [
            'amount' => 12000,
            'idempotency_key' => 'goal-'.Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.goal.sandbox_balance', '12000.00');

        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$goal->id}/withdraw", [
            'amount' => 5000,
            'idempotency_key' => 'goal-out-'.Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.goal.sandbox_balance', '7000.00');

        $this->actingAs($this->customerUser)->getJson('/api/customer/banking')
            ->assertOk()
            ->assertJsonPath('data.account.ledger_balance', '23000.00');
    }

    public function test_customer_cannot_fund_another_customers_goal(): void
    {
        $otherGoal = Customer::where('user_id', $this->recipientUser->id)->firstOrFail()->savingsGoals()->first()
            ?? \App\Models\SavingsGoal::create([
                'reference' => 'BSG-TEST-OTHER',
                'customer_id' => Customer::where('user_id', $this->recipientUser->id)->value('id'),
                'name' => 'Other goal',
                'category' => 'personal',
                'target_amount' => 10000,
                'contribution_amount' => 1000,
                'contribution_frequency' => 'monthly',
                'target_date' => now()->addMonths(6)->toDateString(),
                'status' => 'active',
            ]);

        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$otherGoal->id}/fund", [
            'amount' => 1000,
            'idempotency_key' => 'cross-'.Str::uuid(),
        ])->assertNotFound();
    }

    public function test_every_wallet_movement_posts_a_balanced_double_entry_journal(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 50000,
            'idempotency_key' => 'ledger-deposit-'.Str::uuid(),
        ])->assertCreated();

        $recipientNumber = $this->actingAs($this->recipientUser)->getJson('/api/customer/banking')
            ->json('data.account.account_number');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/transfer', [
            'account_number' => $recipientNumber,
            'amount' => 10000,
            'idempotency_key' => 'ledger-transfer-'.Str::uuid(),
        ])->assertCreated();

        $goal = Customer::where('user_id', $this->customerUser->id)->firstOrFail()->savingsGoals()->firstOrFail();
        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$goal->id}/fund", [
            'amount' => 15000,
            'idempotency_key' => 'ledger-savings-'.Str::uuid(),
        ])->assertCreated();

        $ledger = app(BankLedgerService::class);
        $trial = $ledger->trialBalance();

        $this->assertTrue($trial['balanced'], 'Trial balance must balance.');
        $this->assertSame('0.00', $trial['difference']);
        $this->assertSame(3, \App\Models\BankJournalEntry::count());

        $walletLiability = $ledger->accountBalance('2000');
        $savingsLiability = $ledger->accountBalance('2010');
        $walletTotal = (string) SandboxAccount::sum('ledger_balance');
        $savingsTotal = (string) \App\Models\SavingsGoal::sum('sandbox_balance');

        $this->assertSame(0, bccomp($walletLiability, $walletTotal, 2), 'Wallet liability must equal wallet balances.');
        $this->assertSame(0, bccomp($savingsLiability, $savingsTotal, 2), 'Savings liability must equal funded goals.');
        $this->assertSame(0, bccomp(bcadd($walletLiability, $savingsLiability, 2), $ledger->accountBalance('1000'), 2));
    }
}
