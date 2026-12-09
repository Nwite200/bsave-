<?php

namespace Tests\Feature;

use App\Models\BankJournalEntry;
use App\Models\BankJournalLine;
use App\Models\SandboxAccount;
use App\Models\SavingsGoal;
use App\Models\User;
use App\Models\VipInvestment;
use App\Models\VipInvestmentPayout;
use App\Services\BankLedgerService;
use App\Services\VipInvestmentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class VipInvestmentTest extends TestCase
{
    use RefreshDatabase;

    private User $customerUser;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();

        VipInvestmentPayout::query()->delete();
        VipInvestment::query()->delete();
        SandboxAccount::query()->delete();
        BankJournalLine::query()->delete();
        BankJournalEntry::query()->delete();
        SavingsGoal::query()->update(['sandbox_balance' => 0]);

        $this->customerUser = User::where('email', 'customer@budgets.ng')->firstOrFail();
        $this->customerUser->forceFill([
            'transaction_pin_hash' => Hash::make('2580'),
            'transaction_pin_set_at' => now(),
        ])->save();
    }

    public function test_investment_pays_monthly_returns_and_returns_principal_at_maturity(): void
    {
        $this->fundWallet('1000000.00');

        $response = $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 1000000,
            'idempotency_key' => 'vip-open-'.Str::uuid(),
            'transaction_pin' => '2580',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.principal', '1000000.00')
            ->assertJsonPath('data.monthly_payout', '25000.00')
            ->assertJsonPath('data.tenor_months', 12)
            ->assertJsonPath('data.total_return', '300000.00')
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('summary.active_principal', '1000000.00');

        $investment = VipInvestment::firstOrFail();
        $account = SandboxAccount::where('customer_id', $this->customerUser->customer->id)->firstOrFail();
        $this->assertSame('0.00', (string) $account->available_balance);

        $ledger = app(BankLedgerService::class);
        $this->assertSame('1000000.00', $ledger->accountBalance('2030'));
        $this->assertSame('0.00', $ledger->accountBalance('2000'));

        $service = app(VipInvestmentService::class);
        $first = $service->advance($investment->fresh());
        $this->assertNotNull($first);
        $this->assertSame('1', (string) $investment->fresh()->payouts_made);

        for ($i = 0; $i < 11; $i++) {
            $service->advance($investment->fresh());
        }

        $investment->refresh();
        $this->assertSame('completed', $investment->status);
        $this->assertSame(12, $investment->payouts_made);
        $this->assertSame('300000.00', (string) $investment->total_paid);
        $this->assertNotNull($investment->principal_returned_at);

        $account->refresh();
        $this->assertSame('1300000.00', (string) $account->available_balance);
        $this->assertSame('0.00', $ledger->accountBalance('2030'));
        $this->assertSame('300000.00', $ledger->accountBalance('5200'));
        $this->assertSame('1300000.00', $ledger->accountBalance('2000'));

        $this->assertSame(12, $investment->payouts()->where('kind', 'monthly')->count());
        $this->assertSame(1, $investment->payouts()->where('kind', 'principal')->count());

        $this->actingAs($this->customerUser)->getJson('/api/customer/vip-investments')
            ->assertOk()
            ->assertJsonPath('summary.active_plans', 0)
            ->assertJsonPath('summary.total_earned', '300000.00')
            ->assertJsonPath('data.0.status', 'completed');
    }

    public function test_investment_requires_funds_and_the_minimum_amount(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 1000000,
            'idempotency_key' => 'vip-broke-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->fundWallet('100000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 25000,
            'idempotency_key' => 'vip-small-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertStatus(422)->assertJsonValidationErrors('amount');
    }

    public function test_investment_requires_verified_kyc(): void
    {
        $this->fundWallet('200000.00');
        $customer = $this->customerUser->customer;
        $customer->update(['kyc_status' => 'pending']);

        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 100000,
            'idempotency_key' => 'vip-kyc-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->assertSame(0, VipInvestment::count());
    }

    public function test_investment_is_idempotent_and_pin_protected(): void
    {
        $this->fundWallet('500000.00');
        $key = 'vip-idem-'.Str::uuid();

        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 200000,
            'idempotency_key' => $key,
            'transaction_pin' => '9999',
        ])->assertStatus(422)->assertJsonValidationErrors('transaction_pin');

        $payload = ['amount' => 200000, 'idempotency_key' => $key, 'transaction_pin' => '2580'];

        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', $payload)->assertCreated();
        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', $payload)->assertOk();

        $this->assertSame(1, VipInvestment::count());
        $account = SandboxAccount::where('customer_id', $this->customerUser->customer->id)->firstOrFail();
        $this->assertSame('300000.00', (string) $account->available_balance);
    }

    public function test_due_processing_does_not_pay_the_same_month_twice(): void
    {
        $this->fundWallet('500000.00');
        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 100000,
            'idempotency_key' => 'vip-due-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        $investment = VipInvestment::firstOrFail();
        $investment->forceFill(['next_payout_at' => now()->subDay()])->save();

        $service = app(VipInvestmentService::class);
        $first = $service->processDue();
        $second = $service->processDue();

        $this->assertSame(1, $first['payouts']);
        $this->assertSame(0, $second['payouts']);
        $this->assertSame(1, $investment->payouts()->where('kind', 'monthly')->count());
        $this->assertSame('1', (string) $investment->fresh()->payouts_made);
    }

    public function test_admin_can_run_due_payouts(): void
    {
        $this->fundWallet('500000.00');
        $this->actingAs($this->customerUser)->postJson('/api/customer/vip-investments', [
            'amount' => 100000,
            'idempotency_key' => 'vip-admin-'.Str::uuid(),
            'transaction_pin' => '2580',
        ])->assertCreated();

        VipInvestment::query()->update(['next_payout_at' => now()->subDay()]);
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();

        $this->actingAs($admin)->getJson('/api/admin/vip-investments')
            ->assertOk()
            ->assertJsonPath('summary.active_plans', 1)
            ->assertJsonPath('summary.monthly_liability', '2500.00')
            ->assertJsonPath('summary.due_plans', 1);

        $this->actingAs($admin)->postJson('/api/admin/vip-investments/payouts/run')
            ->assertOk()
            ->assertJsonPath('data.payouts', 1);

        $this->actingAs($admin)->postJson('/api/admin/vip-investments/'.VipInvestment::firstOrFail()->id.'/advance')
            ->assertOk()
            ->assertJsonPath('data.payouts_made', 2);
    }

    private function fundWallet(string $amount): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => $amount,
            'idempotency_key' => 'vip-fund-'.Str::uuid(),
        ])->assertCreated();
    }
}
