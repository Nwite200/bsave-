<?php

namespace Tests\Feature;

use App\Models\AlatPayCollection;
use App\Models\AlatPayWallet;
use App\Models\AlatPayWebhookEvent;
use App\Models\BankJournalEntry;
use App\Models\BankJournalLine;
use App\Models\CustomerKycRecord;
use App\Models\SandboxAccount;
use App\Models\SavingsGoal;
use App\Models\User;
use App\Models\VipInvestment;
use App\Models\VipInvestmentPayout;
use App\Services\BankLedgerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AlatPayTest extends TestCase
{
    use RefreshDatabase;

    private User $customerUser;

    private string $bvn = '22222222222';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();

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
            'alatpay.enabled' => true,
            'alatpay.base_url' => 'https://apibox.alatpay.ng',
            'alatpay.business_id' => 'biz-test-123',
            'alatpay.secret_key' => 'secret-test-123',
            'alatpay.webhook_secret' => 'webhook-secret-123',
            'alatpay.mock' => false,
        ]);

        $this->customerUser = User::where('email', 'customer@budgets.ng')->firstOrFail();
        $this->customerUser->customer->update(['kyc_status' => 'verified']);
        CustomerKycRecord::updateOrCreate(
            ['customer_id' => $this->customerUser->customer->id],
            [
                'bvn_last4' => substr($this->bvn, -4),
                'bvn_fingerprint' => hash_hmac('sha256', $this->bvn, (string) config('app.key')),
                'bvn_status' => 'verified',
                'overall_status' => 'verified',
                'verified_at' => now(),
            ],
        );

        $this->fakeAlatPay();
    }

    public function test_customer_can_create_and_activate_a_static_wallet(): void
    {
        $create = $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/wallet', [
            'bvn' => $this->bvn,
            'consent' => true,
        ]);

        $create->assertCreated()
            ->assertJsonPath('data.status', 'otp_pending');

        $wallet = AlatPayWallet::firstOrFail();
        $this->assertSame('sw-test-1', $wallet->static_wallet_id);
        $this->assertNull($wallet->account_number);

        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/alatpay-wallet/api/v1/staticaccount')
            && $request->hasHeader('Ocp-Apim-Subscription-Key', 'secret-test-123'));

        $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/wallet/verify', [
            'otp' => '123456',
        ])->assertOk()
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.account_number', '03512345678')
            ->assertJsonPath('data.bank_name', 'Wema Bank');

        $this->assertSame('active', $wallet->fresh()->status);
        $this->assertSame('03512345678', $wallet->fresh()->account_number);
    }

    public function test_collections_credit_the_wallet_once_and_keep_the_ledger_balanced(): void
    {
        $this->activateWallet();

        $sync = $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/sync');
        $sync->assertOk()
            ->assertJsonPath('data.collections', 2)
            ->assertJsonPath('data.credited', 2)
            ->assertJsonPath('data.amount', '15000.00');

        $account = SandboxAccount::where('customer_id', $this->customerUser->customer->id)->firstOrFail();
        $this->assertSame('15000.00', (string) $account->available_balance);

        $ledger = app(BankLedgerService::class);
        $this->assertSame('15000.00', $ledger->accountBalance('2000'));
        $this->assertSame('15000.00', $ledger->accountBalance('1000'));
        $this->assertSame(2, AlatPayCollection::whereNotNull('credited_at')->count());

        $again = $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/sync');
        $again->assertOk()->assertJsonPath('data.credited', 0);
        $this->assertSame('15000.00', (string) $account->fresh()->available_balance);

        $this->actingAs($this->customerUser)->getJson('/api/customer/alatpay')
            ->assertOk()
            ->assertJsonPath('data.wallet.account_number', '03512345678')
            ->assertJsonPath('data.summary.total_collected', '15000.00');
    }

    public function test_webhook_signature_is_required_and_triggers_reconciliation(): void
    {
        $this->activateWallet();

        $payload = [
            'event' => 'collection.successful',
            'data' => ['staticAccountId' => 'sw-test-1', 'amount' => 15000],
        ];
        $raw = json_encode($payload);
        $signature = base64_encode(hash_hmac('sha256', $raw, 'webhook-secret-123', true));

        $this->call('POST', '/api/webhooks/alatpay', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_SIGNATURE' => $signature,
        ], $raw)->assertOk()->assertJsonPath('status', true);

        $this->assertSame(2, AlatPayCollection::whereNotNull('credited_at')->count());
        $this->assertSame(1, AlatPayWebhookEvent::where('signature_valid', true)->count());

        $bad = $this->call('POST', '/api/webhooks/alatpay', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_SIGNATURE' => 'not-a-signature',
        ], $raw);
        $bad->assertStatus(401);
        $this->assertSame(2, AlatPayCollection::whereNotNull('credited_at')->count());
    }

    public function test_bvn_must_match_verified_kyc(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/wallet', [
            'bvn' => '11111111111',
            'consent' => true,
        ])->assertStatus(422)->assertJsonValidationErrors('bvn');

        $this->customerUser->customer->update(['kyc_status' => 'pending']);

        $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/wallet', [
            'bvn' => $this->bvn,
            'consent' => true,
        ])->assertStatus(422)->assertJsonValidationErrors('bvn');

        $this->assertSame(0, AlatPayWallet::count());
    }

    public function test_admin_can_sync_all_wallets(): void
    {
        $this->activateWallet();
        $admin = User::where('email', 'admin@budgets.ng')->firstOrFail();

        $this->actingAs($admin)->postJson('/api/admin/alatpay/sync')
            ->assertOk()
            ->assertJsonPath('data.credited', 2);

        $this->actingAs($admin)->getJson('/api/admin/alatpay')
            ->assertOk()
            ->assertJsonPath('config.enabled', true)
            ->assertJsonPath('summary.active_wallets', 1)
            ->assertJsonPath('summary.total_collected', '15000.00');
    }

    private function activateWallet(): void
    {
        $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/wallet', [
            'bvn' => $this->bvn,
            'consent' => true,
        ])->assertCreated();

        $this->actingAs($this->customerUser)->postJson('/api/customer/alatpay/wallet/verify', [
            'otp' => '123456',
        ])->assertOk();
    }

    private function fakeAlatPay(): void
    {
        Http::fake([
            'https://apibox.alatpay.ng/alatpay-wallet/api/v1/staticaccount' => Http::response([
                'id' => 'sw-test-1',
                'otpTrackingID' => 'otp-test-1',
                'message' => 'An OTP has been sent to the phone number linked to the BVN.',
            ], 200),
            'https://apibox.alatpay.ng/alatpay-wallet/api/v1/staticaccount/validateAndCreate' => Http::response([
                'id' => 'sw-test-1',
                'accountNumber' => '03512345678',
                'accountName' => 'Budget Save – Adaeze Okafor',
                'phoneNumber' => '080*******01',
            ], 200),
            'https://apibox.alatpay.ng/alatpay-wallet/api/v1/staticaccount/collectionhistory*' => Http::response([
                'staticAccountTransactionResponses' => [
                    [
                        'staticAccountTransactionId' => 'atx-001',
                        'status' => 1,
                        'accountNumber' => '03512345678',
                        'narration' => 'NIP: Chinedu Balogun - transfer',
                        'amount' => 10000,
                        'transactionDate' => now()->subDay()->toIso8601String(),
                    ],
                    [
                        'staticAccountTransactionId' => 'atx-002',
                        'status' => 1,
                        'accountNumber' => '03512345678',
                        'narration' => 'NIP: Zainab Ali - transfer',
                        'amount' => 5000,
                        'transactionDate' => now()->toIso8601String(),
                    ],
                ],
                'pagingData' => ['currentPage' => 1, 'totalPages' => 1, 'hasNext' => false],
            ], 200),
        ]);
    }
}
