<?php

namespace Tests\Feature;

use App\Services\Payout\WemaPayoutClient;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WemaPayoutClientTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        config([
            'wema_payout.base_url' => 'https://wema.test',
            'wema_payout.username' => 'merchant-user',
            'wema_payout.password' => 'merchant-password',
            'wema_payout.vendor_id' => 'vendor-1',
            'wema_payout.encryption_key' => null,
            'wema_payout.iv' => null,
            'wema_payout.encrypt_fields' => [],
            'wema_payout.decrypt_response' => false,
            'wema_payout.token_ttl' => 3000,
            'wema_payout.timeout' => 5,
            'wema_payout.paths' => [
                'auth' => '/api/Authentication/authenticate',
                'banks' => '/api/WMServices/GetNIPBanks',
                'name_enquiry' => '/api/WMServices/NIPNameEnquiry',
                'transfer' => '/api/WMServices/NIPFundTransfer',
                'status' => '/api/GetTransactionStatus',
                'balance' => null,
            ],
        ]);
    }

    public function test_token_is_cached_and_reused(): void
    {
        $authCalls = 0;
        Http::fake([
            'https://wema.test/api/Authentication/authenticate' => function () use (&$authCalls) {
                $authCalls++;

                return Http::response(['data' => ['token' => 'token-1']], 200);
            },
            'https://wema.test/api/WMServices/GetNIPBanks' => Http::response([
                'data' => [
                    ['bankCode' => '035', 'bankName' => 'Wema Bank'],
                    ['bankCode' => '044', 'bankName' => 'Access Bank'],
                ],
            ], 200),
        ]);

        $client = app(WemaPayoutClient::class);
        $this->assertSame('035', $client->banks()[0]['code']);
        $client->banks();

        $this->assertSame(1, $authCalls);

        Cache::flush();
        $client->banks();
        $this->assertSame(2, $authCalls);
    }

    public function test_401_refreshes_the_token_once(): void
    {
        $authCalls = 0;
        $bankCalls = 0;
        Http::fake([
            'https://wema.test/api/Authentication/authenticate' => function () use (&$authCalls) {
                $authCalls++;

                return Http::response(['data' => ['token' => 'token-'.$authCalls]], 200);
            },
            'https://wema.test/api/WMServices/GetNIPBanks' => function () use (&$bankCalls) {
                $bankCalls++;

                return $bankCalls === 1
                    ? Http::response(['message' => 'Expired'], 401)
                    : Http::response(['data' => [['bankCode' => '035', 'bankName' => 'Wema Bank']]], 200);
            },
        ]);

        $banks = app(WemaPayoutClient::class)->banks();

        $this->assertSame('Wema Bank', $banks[0]['name']);
        $this->assertSame(2, $authCalls);
        $this->assertSame(2, $bankCalls);
    }

    public function test_name_enquiry_returns_the_resolved_account(): void
    {
        Http::fake([
            'https://wema.test/api/Authentication/authenticate' => Http::response(['data' => ['token' => 'token-1']], 200),
            'https://wema.test/api/WMServices/NIPNameEnquiry' => Http::response([
                'data' => ['bankCode' => '035', 'bankName' => 'Wema Bank', 'accountNumber' => '0123456789', 'accountName' => 'ADA OKAFOR'],
            ], 200),
        ]);

        $result = app(WemaPayoutClient::class)->nameEnquiry('035', '0123456789');

        $this->assertSame('ADA OKAFOR', $result['account_name']);
        $this->assertSame('035', $result['bank_code']);
    }
}
