<?php

namespace App\Services;

use App\Exceptions\AlatPayException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class AlatPayClient
{
    public function configured(): bool
    {
        if ((bool) config('alatpay.mock')) {
            return true;
        }

        return (bool) config('alatpay.enabled')
            && filled(config('alatpay.business_id'))
            && filled(config('alatpay.secret_key'));
    }

    public function enabled(): bool
    {
        return (bool) config('alatpay.enabled') && $this->configured();
    }

    public function assertConfigured(): void
    {
        if (! $this->configured()) {
            throw new AlatPayException('ALATPay is not configured. Add the business ID and secret key on the server.');
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function createStaticWallet(string $bvn, ?string $email = null): array
    {
        if ($this->mock()) {
            return [
                'id' => (string) Str::uuid(),
                'otpTrackingID' => (string) Str::uuid(),
                'message' => 'An OTP has been sent to the phone number linked to the BVN.',
            ];
        }

        return $this->post('/alatpay-wallet/api/v1/staticaccount', array_filter([
            'businessId' => (string) config('alatpay.business_id'),
            'staticWalletType' => (int) config('alatpay.static_wallet_type', 1),
            'bvn' => $bvn,
            'email' => $email,
        ], fn ($value) => $value !== null && $value !== ''));
    }

    /**
     * @return array<string, mixed>
     */
    public function validateStaticWallet(string $staticWalletId, string $otp, string $trackingId): array
    {
        if ($this->mock()) {
            return [
                'id' => $staticWalletId,
                'accountNumber' => '035'.str_pad((string) random_int(0, 99999999), 8, '0', STR_PAD_LEFT),
                'accountName' => 'Budget Save – Static Wallet',
                'phoneNumber' => null,
            ];
        }

        return $this->post('/alatpay-wallet/api/v1/staticaccount/validateAndCreate', [
            'staticWalletId' => $staticWalletId,
            'businessId' => (string) config('alatpay.business_id'),
            'otp' => $otp,
            'trackingId' => $trackingId,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function walletDetails(string $staticAccountId): array
    {
        if ($this->mock()) {
            return [
                'accountNumber' => null,
                'accountName' => 'Budget Save – Static Wallet',
                'accountBalance' => 0,
                'bankName' => (string) config('alatpay.bank_name', 'Wema Bank'),
                'status' => 1,
            ];
        }

        return $this->get('/alatpay-wallet/api/v1/staticaccount/staticAccountId', [
            'StaticAccountId' => $staticAccountId,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function listStaticWallets(int $page = 1, int $limit = 50): array
    {
        if ($this->mock()) {
            return ['staticAccountResponses' => [], 'pagingData' => ['currentPage' => $page, 'totalPages' => 0, 'hasNext' => false]];
        }

        return $this->get('/alatpay-wallet/api/v1/staticaccount', [
            'PageNumber' => $page,
            'Limit' => $limit,
            'BusinessId' => (string) config('alatpay.business_id'),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function collectionHistory(string $staticAccountId, int $page = 1, int $limit = 50): array
    {
        if ($this->mock()) {
            return [
                'staticAccountTransactionResponses' => [],
                'pagingData' => ['currentPage' => $page, 'totalPages' => 0, 'hasNext' => false],
            ];
        }

        return $this->get('/alatpay-wallet/api/v1/staticaccount/collectionhistory', [
            'PageNumber' => $page,
            'Limit' => $limit,
            'Status' => 1,
            'StaticAccountId' => $staticAccountId,
            'PageSize' => $limit,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function transaction(string $transactionId): array
    {
        if ($this->mock()) {
            return ['data' => ['id' => $transactionId, 'status' => 'pending']];
        }

        return $this->get('/alatpaytransaction/api/v1/transactions/'.rawurlencode($transactionId));
    }

    /**
     * @return array<string, mixed>
     */
    public function transactions(array $query = []): array
    {
        if ($this->mock()) {
            return ['data' => [], 'pagination' => []];
        }

        return $this->get('/alatpaytransaction/api/v1/transactions', array_merge([
            'Page' => 1,
            'Limit' => 50,
            'BusinessId' => (string) config('alatpay.business_id'),
        ], $query));
    }

    /**
     * @return array<string, mixed>
     */
    public function settlements(array $query = []): array
    {
        if ($this->mock()) {
            return ['data' => [], 'pagination' => []];
        }

        return $this->get('/payment-settlement/api/v1/settlements', array_merge([
            'businessId' => (string) config('alatpay.business_id'),
        ], $query));
    }

    public function verifyWebhookSignature(string $payload, ?string $signature): bool
    {
        $secret = (string) config('alatpay.webhook_secret');
        if ($secret === '' || ! $signature) {
            return false;
        }

        $expected = base64_encode(hash_hmac('sha256', $payload, $secret, true));

        return hash_equals($expected, trim($signature));
    }

    /**
     * @return array<string, mixed>
     */
    private function post(string $path, array $payload): array
    {
        $this->assertConfigured();

        return $this->parse(
            $this->http()->post($path, $payload),
            $path,
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function get(string $path, array $query = []): array
    {
        $this->assertConfigured();

        return $this->parse(
            $this->http()->get($path, $query),
            $path,
        );
    }

    private function http(): \Illuminate\Http\Client\PendingRequest
    {
        return Http::baseUrl(rtrim((string) config('alatpay.base_url'), '/'))
            ->withHeaders([
                'Ocp-Apim-Subscription-Key' => (string) config('alatpay.secret_key'),
                'Accept' => 'application/json',
            ])
            ->asJson()
            ->timeout((int) config('alatpay.timeout', 30));
    }

    /**
     * @return array<string, mixed>
     */
    private function parse(Response $response, string $path): array
    {
        $json = $response->json();
        if (! is_array($json)) {
            $json = ['raw' => $response->body()];
        }

        if ($response->failed() || (($json['status'] ?? true) === false)) {
            $message = (string) ($json['message'] ?? $json['error'] ?? 'ALATPay request failed.');
            throw new AlatPayException($message, $response->status(), $json);
        }

        return $json;
    }

    private function mock(): bool
    {
        return (bool) config('alatpay.mock') && ! app()->environment('production');
    }
}
