<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\BankJournalEntry;
use App\Models\BankJournalLine;
use App\Models\SandboxAccount;
use App\Models\SavingsGoal;
use App\Services\BankLedgerService;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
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
        // Demo seeding funds the wallet for the live sandbox; banking tests start from zero.
        SandboxAccount::query()->delete();
        BankJournalLine::query()->delete();
        BankJournalEntry::query()->delete();
        SavingsGoal::query()->update(['sandbox_balance' => 0]);
        $this->customerUser = User::where('email', 'customer@budgets.ng')->firstOrFail();
        $this->recipientUser = User::where('email', 'chinedu@example.ng')->firstOrFail();
        foreach ([$this->customerUser, $this->recipientUser] as $user) {
            $user->forceFill(['transaction_pin_hash' => Hash::make('2580'), 'transaction_pin_set_at' => now()])->save();
        }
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
            'transaction_pin' => '2580',
        ])->assertStatus(422)->assertJsonValidationErrors('amount');
    }

    public function test_transfer_moves_funds_between_two_sandbox_accounts(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 10000,
            'idempotency_key' => 'fund-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $recipientNumber = $this->actingAs($this->recipientUser)->getJson('/api/customer/banking')
            ->json('data.account.account_number');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/transfer', [
            'account_number' => $recipientNumber,
            'amount' => 4000,
            'idempotency_key' => 'transfer-'.Str::uuid(),
            'transaction_pin' => '2580',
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
            'transaction_pin' => '2580',
        ])->assertCreated();

        $goal = Customer::where('user_id', $this->customerUser->id)->firstOrFail()->savingsGoals()->firstOrFail();

        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$goal->id}/fund", [
            'amount' => 12000,
            'idempotency_key' => 'goal-'.Str::uuid(),
            'transaction_pin' => '2580',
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
            'transaction_pin' => '2580',
        ])->assertCreated();

        $recipientNumber = $this->actingAs($this->recipientUser)->getJson('/api/customer/banking')
            ->json('data.account.account_number');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/transfer', [
            'account_number' => $recipientNumber,
            'amount' => 10000,
            'idempotency_key' => 'ledger-transfer-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $goal = Customer::where('user_id', $this->customerUser->id)->firstOrFail()->savingsGoals()->firstOrFail();
        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$goal->id}/fund", [
            'amount' => 15000,
            'idempotency_key' => 'ledger-savings-'.Str::uuid(),
            'transaction_pin' => '2580',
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

    public function test_outbound_limits_are_enforced_server_side(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 50000,
            'idempotency_key' => 'limit-deposit-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $account = SandboxAccount::where('customer_id', Customer::where('user_id', $this->customerUser->id)->value('id'))->firstOrFail();
        $account->update(['per_transaction_limit' => 10000, 'daily_out_limit' => 15000, 'monthly_out_limit' => 100000]);

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 20000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'limit-over-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 10000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'limit-one-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 10000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'limit-two-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertStatus(422)->assertJsonValidationErrors('amount');
    }

    public function test_statement_reconciles_opening_and_closing_balances(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 10000,
            'idempotency_key' => 'stmt-deposit-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 2000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'stmt-withdraw-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $goal = Customer::where('user_id', $this->customerUser->id)->firstOrFail()->savingsGoals()->firstOrFail();
        $this->actingAs($this->customerUser)->postJson("/api/customer/banking/savings-goals/{$goal->id}/fund", [
            'amount' => 3000,
            'idempotency_key' => 'stmt-savings-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $today = now()->toDateString();
        $statement = $this->actingAs($this->customerUser)
            ->getJson("/api/customer/banking/statement?from={$today}&to={$today}");

        $statement->assertOk()
            ->assertJsonPath('data.opening_balance', '0.00')
            ->assertJsonPath('data.closing_balance', '5000.00')
            ->assertJsonPath('data.total_credits', '10000.00')
            ->assertJsonPath('data.total_debits', '5000.00');

        $this->assertCount(3, $statement->json('data.transactions'));

        $download = $this->actingAs($this->customerUser)
            ->get("/api/customer/banking/statement/download?from={$today}&to={$today}");
        $download->assertOk();
        $this->assertStringContainsString('text/csv', (string) $download->headers->get('content-type'));
    }

    public function test_admin_can_read_the_bank_trial_balance(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 7000,
            'idempotency_key' => 'admin-tb-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();
        $this->actingAs($admin)->getJson('/api/admin/banking/trial-balance')
            ->assertOk()
            ->assertJsonPath('data.balanced', true)
            ->assertJsonPath('data.difference', '0.00');

        $this->actingAs($this->customerUser)->getJson('/api/admin/banking/trial-balance')->assertForbidden();
    }

    public function test_debit_requires_the_transaction_pin(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 5000,
            'idempotency_key' => 'pin-deposit-'.Str::uuid(),
        ])->assertCreated();

        $missing = $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 1000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'pin-missing-'.Str::uuid(),
        ]);
        $missing->assertStatus(422)->assertJsonValidationErrors('transaction_pin');

        $wrong = $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 1000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'pin-wrong-'.Str::uuid(),
            'transaction_pin' => '0001',
        ]);
        $wrong->assertStatus(422)->assertJsonValidationErrors('transaction_pin');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/withdraw', [
            'amount' => 1000,
            'destination' => 'Sandbox ATM',
            'idempotency_key' => 'pin-ok-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();
    }

    public function test_customer_can_set_a_transaction_pin(): void
    {
        $user = User::where('email', 'fatima@example.ng')->firstOrFail();

        $this->actingAs($user)->postJson('/api/customer/banking/pin', [
            'current_password' => 'BudgetS!Demo2026',
            'pin' => '2580',
            'pin_confirmation' => '2580',
        ])->assertOk();

        $this->assertTrue((bool) $user->fresh()->transaction_pin_hash);
        $this->actingAs($user)->getJson('/api/customer/banking/pin')->assertOk()->assertJsonPath('data.set', true);
    }

    public function test_transaction_history_supports_totals_filters_and_search(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => 50000,
            'idempotency_key' => 'history-deposit-'.Str::uuid(),
            'narration' => 'Salary credit',
            'transaction_pin' => '2580',
        ])->assertCreated();

        $recipientNumber = $this->actingAs($this->recipientUser)->getJson('/api/customer/banking')
            ->json('data.account.account_number');

        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/transfer', [
            'account_number' => $recipientNumber,
            'amount' => 10000,
            'idempotency_key' => 'history-transfer-'.Str::uuid(),
            'narration' => 'Rent payment',
            'transaction_pin' => '2580',
        ])->assertCreated();

        $history = $this->actingAs($this->customerUser)
            ->getJson('/api/customer/banking/transactions?per_page=5&page=1');

        $history->assertOk()
            ->assertJsonPath('totals.money_in', '50000.00')
            ->assertJsonPath('totals.money_out', '10000.00')
            ->assertJsonPath('totals.net', '40000.00')
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.last_page', 1);

        $this->assertCount(2, $history->json('data'));

        $credits = $this->actingAs($this->customerUser)
            ->getJson('/api/customer/banking/transactions?direction=credit');
        $credits->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.type', 'deposit');

        $search = $this->actingAs($this->customerUser)
            ->getJson('/api/customer/banking/transactions?search=rent');
        $search->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.type', 'transfer_out');

        $this->actingAs($this->customerUser)
            ->getJson('/api/customer/banking/transactions?direction=sideways')
            ->assertStatus(422)
            ->assertJsonValidationErrors('direction');
    }

    public function test_weak_transaction_pins_are_rejected(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/pin', [
            'current_password' => 'BudgetS!Demo2026',
            'pin' => '1234',
            'pin_confirmation' => '1234',
        ])->assertStatus(422)->assertJsonValidationErrors('pin');
    }
}
