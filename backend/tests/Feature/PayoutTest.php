<?php

namespace Tests\Feature;

use App\Models\AlatPayCollection;
use App\Models\AlatPayWallet;
use App\Models\AlatPayWebhookEvent;
use App\Models\BankJournalEntry;
use App\Models\BankJournalLine;
use App\Models\PayoutEvent;
use App\Models\PayoutRequest;
use App\Models\SandboxAccount;
use App\Models\SavingsGoal;
use App\Models\User;
use App\Models\VipInvestment;
use App\Models\VipInvestmentPayout;
use App\Services\BankLedgerService;
use App\Services\Payout\AesCbc;
use App\Services\Payout\PayoutProvider;
use App\Services\Payout\PayoutResult;
use App\Services\Payout\PayoutService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Tests\Support\FakePayoutProvider;
use Tests\TestCase;

class PayoutTest extends TestCase
{
    use RefreshDatabase;

    private User $customerUser;

    private FakePayoutProvider $provider;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();

        PayoutEvent::query()->delete();
        PayoutRequest::query()->delete();
        AlatPayWebhookEvent::query()->delete();
        AlatPayCollection::query()->delete();
        AlatPayWallet::query()->delete();
        VipInvestmentPayout::query()->delete();
        VipInvestment::query()->delete();
        SandboxAccount::query()->delete();
        BankJournalLine::query()->delete();
        BankJournalEntry::query()->delete();
        SavingsGoal::query()->update(['sandbox_balance' => 0]);

        config([
            'wema_payout.enabled' => true,
            'wema_payout.verified' => true,
            'wema_payout.mock' => false,
            'wema_payout.fee' => '0.00',
            'wema_payout.min_amount' => '100.00',
            'wema_payout.max_amount' => '1000000.00',
        ]);

        $this->provider = new FakePayoutProvider();
        $this->app->instance(PayoutProvider::class, $this->provider);

        $this->customerUser = User::where('email', 'customer@budgets.ng')->firstOrFail();
        $this->customerUser->forceFill([
            'transaction_pin_hash' => Hash::make('2580'),
            'transaction_pin_set_at' => now(),
        ])->save();
    }

    public function test_successful_withdrawal_reserves_and_settles_the_ledger(): void
    {
        $this->fund('100000.00');

        $response = $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000));

        $response->assertCreated()
            ->assertJsonPath('data.status', 'successful')
            ->assertJsonPath('data.amount', '30000.00');

        $payout = PayoutRequest::firstOrFail();
        $account = SandboxAccount::where('customer_id', $this->customerUser->customer->id)->firstOrFail();
        $ledger = app(BankLedgerService::class);

        $this->assertSame('70000.00', (string) $account->available_balance);
        $this->assertSame('0.00', $ledger->accountBalance('2050'));
        $this->assertSame('70000.00', $ledger->accountBalance('1000'));
        $this->assertSame('70000.00', $ledger->accountBalance('2000'));
        $this->assertSame('completed', $payout->walletTransaction->status);
        $this->assertSame(1, $this->provider->transferCalls);
    }

    public function test_failed_withdrawal_releases_funds_and_records_a_refund(): void
    {
        $this->provider->nextTransfer = PayoutResult::failed('Bank declined.', ['fake' => true], 'DECLINED');
        $this->fund('100000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))
            ->assertCreated()
            ->assertJsonPath('data.status', 'failed');

        $payout = PayoutRequest::firstOrFail();
        $account = SandboxAccount::where('customer_id', $this->customerUser->customer->id)->firstOrFail();
        $ledger = app(BankLedgerService::class);

        $this->assertSame('100000.00', (string) $account->available_balance);
        $this->assertSame('0.00', $ledger->accountBalance('2050'));
        $this->assertSame('100000.00', $ledger->accountBalance('1000'));
        $this->assertSame('reversed', $payout->walletTransaction->status);
        $this->assertNotNull($payout->reversal_transaction_id);
        $this->assertSame('payout_reversal', $payout->reversalTransaction->type);
    }

    public function test_timeout_is_unknown_and_reconciliation_settles_it(): void
    {
        $this->provider->nextTransfer = PayoutResult::unknown('Timed out.', ['fake' => true], 'TIMEOUT');
        $this->fund('100000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))
            ->assertCreated()
            ->assertJsonPath('data.status', 'unknown');

        $payout = PayoutRequest::firstOrFail();
        $ledger = app(BankLedgerService::class);
        $this->assertSame('30,000.00', number_format((float) $ledger->accountBalance('2050'), 2));

        $this->provider->nextStatus = PayoutResult::successful('BANK-REF', 'Settled.', ['fake' => true], '00');

        $this->actingAs($this->customerUser)->postJson("/api/customer/payouts/{$payout->id}/refresh")
            ->assertOk()
            ->assertJsonPath('data.status', 'successful');

        $this->assertSame('0.00', $ledger->accountBalance('2050'));
        $this->assertSame('70000.00', $ledger->accountBalance('1000'));
        $this->assertSame('70000.00', (string) $payout->account->fresh()->available_balance);
    }

    public function test_unknown_then_failed_releases_once(): void
    {
        $this->provider->nextTransfer = PayoutResult::unknown('Timed out.', ['fake' => true], 'TIMEOUT');
        $this->fund('100000.00');
        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))->assertCreated();
        $payout = PayoutRequest::firstOrFail();

        $this->provider->nextStatus = PayoutResult::failed('Declined after review.', ['fake' => true], 'DECLINED');
        $this->actingAs($this->customerUser)->postJson("/api/customer/payouts/{$payout->id}/refresh")->assertOk();

        $account = $payout->account->fresh();
        $this->assertSame('100000.00', (string) $account->available_balance);
        $this->assertSame('failed', $payout->fresh()->status);

        $this->actingAs($this->customerUser)->postJson("/api/customer/payouts/{$payout->id}/refresh")->assertOk();
        $this->assertSame('100000.00', (string) $account->fresh()->available_balance);
    }

    public function test_duplicate_idempotency_key_does_not_debit_twice(): void
    {
        $this->fund('100000.00');
        $payload = $this->payload(30000);

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $payload)->assertCreated();
        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $payload)->assertOk();

        $this->assertSame(1, PayoutRequest::count());
        $this->assertSame(1, $this->provider->transferCalls);
        $this->assertSame('70000.00', (string) PayoutRequest::firstOrFail()->account->fresh()->available_balance);
    }

    public function test_insufficient_balance_is_rejected_before_reservation(): void
    {
        $this->fund('1000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(5000))
            ->assertStatus(422)
            ->assertJsonValidationErrors('amount');

        $this->assertSame(0, PayoutRequest::count());
        $this->assertSame('1000.00', (string) SandboxAccount::firstOrFail()->available_balance);
    }

    public function test_transaction_pin_is_required(): void
    {
        $this->fund('100000.00');
        $payload = $this->payload(30000);
        $payload['transaction_pin'] = '9999';

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors('transaction_pin');

        $this->assertSame(0, PayoutRequest::count());
        $this->assertSame('100000.00', (string) SandboxAccount::firstOrFail()->available_balance);
    }

    public function test_customer_cannot_view_another_customers_payout(): void
    {
        $this->fund('100000.00');
        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))->assertCreated();
        $payout = PayoutRequest::firstOrFail();

        $other = User::where('email', 'chinedu@example.ng')->firstOrFail();
        $this->actingAs($other)->getJson("/api/customer/payouts/{$payout->id}")->assertNotFound();
    }

    public function test_admin_can_filter_and_reconcile_unknown_payouts(): void
    {
        $this->provider->nextTransfer = PayoutResult::unknown('Timed out.', ['fake' => true], 'TIMEOUT');
        $this->fund('100000.00');
        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))->assertCreated();
        $payout = PayoutRequest::firstOrFail();

        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();
        $this->actingAs($admin)->getJson('/api/admin/payouts?status=unknown')
            ->assertOk()
            ->assertJsonPath('summary.pending', 1)
            ->assertJsonPath('data.total', 1);

        $this->provider->nextStatus = PayoutResult::successful('BANK-REF', 'Settled.', ['fake' => true], '00');
        $this->actingAs($admin)->postJson("/api/admin/payouts/{$payout->id}/reconcile")
            ->assertOk()
            ->assertJsonPath('data.status', 'successful');
    }

    public function test_reversal_after_success_credits_only_once(): void
    {
        $this->fund('100000.00');
        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))->assertCreated();
        $payout = PayoutRequest::firstOrFail();

        $service = app(PayoutService::class);
        $service->markReversed($payout, 'Bank reversal', 'REVERSED', ['fake' => true]);
        $service->markReversed($payout->fresh(), 'Bank reversal', 'REVERSED', ['fake' => true]);

        $account = $payout->account->fresh();
        $this->assertSame('100000.00', (string) $account->available_balance);
        $this->assertSame('reversed', $payout->fresh()->status);
        $this->assertSame('0.00', app(BankLedgerService::class)->accountBalance('2050'));
        $this->assertSame('100000.00', app(BankLedgerService::class)->accountBalance('1000'));
    }

    public function test_concurrent_style_second_withdrawal_cannot_overdraw(): void
    {
        $this->fund('50000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(40000, 'first-'.Str::uuid()))->assertCreated();
        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(40000, 'second-'.Str::uuid()))
            ->assertStatus(422)
            ->assertJsonValidationErrors('amount');

        $this->assertSame(1, PayoutRequest::count());
        $this->assertSame('10000.00', (string) SandboxAccount::firstOrFail()->available_balance);
    }

    public function test_disabled_provider_rejects_without_reserving_funds(): void
    {
        $this->provider->enabled = false;
        $this->fund('100000.00');

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts', $this->payload(30000))
            ->assertStatus(423);

        $this->assertSame(0, PayoutRequest::count());
        $this->assertSame('100000.00', (string) SandboxAccount::firstOrFail()->available_balance);
    }

    public function test_customer_cannot_access_admin_payouts(): void
    {
        $this->actingAs($this->customerUser)->getJson('/api/admin/payouts')->assertForbidden();
    }

    public function test_bank_list_and_name_enquiry(): void
    {
        $this->actingAs($this->customerUser)->getJson('/api/customer/payouts/banks')
            ->assertOk()
            ->assertJsonPath('data.0.code', '035');

        $this->actingAs($this->customerUser)->postJson('/api/customer/payouts/name-enquiry', [
            'bank_code' => '035',
            'account_number' => '0123456789',
        ])->assertOk()
            ->assertJsonPath('data.account_name', 'TEST ACCOUNT 6789');
    }

    public function test_aes_cbc_round_trip_and_key_validation(): void
    {
        $key = str_repeat('k', 32);
        $iv = str_repeat('i', 16);
        $encrypted = AesCbc::encrypt('withdrawal-password', $key, $iv);

        $this->assertNotSame('withdrawal-password', $encrypted);
        $this->assertSame('withdrawal-password', AesCbc::decrypt($encrypted, $key, $iv));

        $this->expectException(InvalidArgumentException::class);
        AesCbc::encrypt('x', 'short', $iv);
    }

    private function fund(string $amount): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/banking/deposit', [
            'amount' => $amount,
            'idempotency_key' => 'payout-fund-'.Str::uuid(),
        ])->assertCreated();
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(float $amount, ?string $key = null): array
    {
        return [
            'amount' => $amount,
            'bank_code' => '035',
            'bank_name' => 'Wema Bank',
            'account_number' => '0123456789',
            'account_name' => 'TEST ACCOUNT 6789',
            'narration' => 'Test withdrawal',
            'idempotency_key' => $key ?? 'payout-'.Str::uuid(),
            'transaction_pin' => '2580',
        ];
    }
}
