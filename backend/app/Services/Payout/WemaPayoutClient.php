<?php

namespace App\Services\Payout;

use App\Models\PayoutRequest;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * HTTP adapter for the Wema Merchant Payout API.
 *
 * IMPORTANT: the public ALATPay developer portal does not expose the payout
 * request/response schema. The field names below are isolated here and must be
 * confirmed against the official Wema specification before WEMA_PAYOUT_VERIFIED
 * is enabled. Live calls are blocked by WemaPayoutProvider::enabled().
 */
class WemaPayoutClient
{
    public function configured(): bool
    {
        return filled(config('wema_payout.base_url'))
            && filled(config('wema_payout.username'))
            && filled(config('wema_payout.password'))
            && filled(config('wema_payout.vendor_id'));
    }

    /**
     * @return array<int, array{code:string,name:string}>
     */
    public function banks(): array
    {
        $response = $this->request('post', $this->path('banks'), [
            'vendorId' => (string) config('wema_payout.vendor_id'),
        ]);

        $rows = $this->rows($response, ['data', 'banks', 'result', 'nipBanks']);
        $banks = [];
        foreach ($rows as $row) {
            if (! is_array($row)) {
                continue;
            }
            $code = (string) ($row['bankCode'] ?? $row['code'] ?? $row['bankcode'] ?? '');
            $name = (string) ($row['bankName'] ?? $row['name'] ?? $row['bankname'] ?? '');
            if ($code !== '' && $name !== '') {
                $banks[$code] = ['code' => $code, 'name' => $name];
            }
        }

        return array_values($banks);
    }

    /**
     * @return array{bank_code:string,bank_name:string,account_number:string,account_name:string}
     */
    public function nameEnquiry(string $bankCode, string $accountNumber): array
    {
        $response = $this->request('post', $this->path('name_enquiry'), [
            'vendorId' => (string) config('wema_payout.vendor_id'),
            'bankCode' => $bankCode,
            'accountNumber' => $accountNumber,
        ]);

        $data = $this->firstData($response);
        $accountName = (string) ($data['accountName'] ?? $data['account_name'] ?? $data['name'] ?? '');
        if ($accountName === '') {
            throw new PayoutProviderException('The bank could not resolve that account name.', false, 'NAME_ENQUIRY_FAILED', $this->redact($response));
        }

        return [
            'bank_code' => (string) ($data['bankCode'] ?? $bankCode),
            'bank_name' => (string) ($data['bankName'] ?? $data['bank_name'] ?? ''),
            'account_number' => (string) ($data['accountNumber'] ?? $data['account_number'] ?? $accountNumber),
            'account_name' => $accountName,
        ];
    }

    public function transfer(PayoutRequest $payout): PayoutResult
    {
        $response = $this->request('post', $this->path('transfer'), [
            'vendorId' => (string) config('wema_payout.vendor_id'),
            'bankCode' => $payout->bank_code,
            'accountNumber' => $payout->account_number,
            'accountName' => $payout->account_name,
            'amount' => (float) $payout->amount,
            'currency' => (string) config('wema_payout.currency', 'NGN'),
            'narration' => $payout->narration ?: 'Budget Save withdrawal',
            'reference' => $payout->reference,
            'transactionReference' => $payout->reference,
        ]);

        return $this->normalise($response, $payout->reference);
    }

    public function status(PayoutRequest $payout): PayoutResult
    {
        $response = $this->request('get', $this->path('status'), [], [
            'vendorId' => (string) config('wema_payout.vendor_id'),
            'reference' => $payout->provider_reference ?: $payout->reference,
            'transactionReference' => $payout->provider_reference ?: $payout->reference,
        ]);

        return $this->normalise($response, $payout->provider_reference ?: $payout->reference);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function balance(): ?array
    {
        if (! filled(config('wema_payout.paths.balance'))) {
            return null;
        }

        return $this->request('get', $this->path('balance'), [], [
            'vendorId' => (string) config('wema_payout.vendor_id'),
        ]);
    }

    private function token(): string
    {
        $cacheKey = 'wema:payout:token:'.md5(implode('|', [
            (string) config('wema_payout.base_url'),
            (string) config('wema_payout.username'),
            (string) config('wema_payout.vendor_id'),
        ]));

        return (string) Cache::remember($cacheKey, (int) config('wema_payout.token_ttl', 3000), function () {
            $response = Http::baseUrl(rtrim((string) config('wema_payout.base_url'), '/'))
                ->acceptJson()
                ->asJson()
                ->timeout((int) config('wema_payout.timeout', 30))
                ->post($this->path('auth'), $this->prepare([
                    'username' => (string) config('wema_payout.username'),
                    'password' => (string) config('wema_payout.password'),
                    'vendorId' => (string) config('wema_payout.vendor_id'),
                ]));

            if ($response->failed()) {
                throw new PayoutProviderException('Wema authentication failed.', false, 'AUTH_FAILED', $this->redact($response->json() ?: []));
            }

            $json = $this->decode($response->body());
            $data = $this->firstData($json);
            $token = (string) ($data['token'] ?? $data['accessToken'] ?? $data['access_token'] ?? $json['token'] ?? $json['access_token'] ?? '');
            if ($token === '') {
                throw new PayoutProviderException('Wema did not return an access token.', true, 'AUTH_NO_TOKEN', $this->redact($json));
            }

            return $token;
        });
    }

    /**
     * @return array<string, mixed>
     */
    private function request(string $method, string $path, array $payload = [], array $query = []): array
    {
        try {
            $response = $this->send($method, $path, $payload, $query, $this->token());

            if ($response->status() === 401) {
                $this->forgetToken();
                $response = $this->send($method, $path, $payload, $query, $this->token());
            }
        } catch (ConnectionException|PayoutProviderException $error) {
            if ($error instanceof PayoutProviderException && ! $error->unknown) {
                throw $error;
            }
            throw new PayoutProviderException($error->getMessage(), true, 'TIMEOUT', []);
        } catch (Throwable $error) {
            throw new PayoutProviderException('Could not reach the payout provider.', true, 'TRANSPORT', []);
        }

        $json = $this->decode($response->body());
        if ($response->failed()) {
            throw new PayoutProviderException(
                (string) ($json['message'] ?? $json['responseMessage'] ?? 'The payout provider rejected the request.'),
                $response->serverError(),
                (string) ($json['code'] ?? $json['responseCode'] ?? $response->status()),
                $this->redact($json),
            );
        }

        return $json;
    }

    private function send(string $method, string $path, array $payload, array $query, string $token)
    {
        $request = Http::baseUrl(rtrim((string) config('wema_payout.base_url'), '/'))
            ->withToken($token)
            ->acceptJson()
            ->asJson()
            ->timeout((int) config('wema_payout.timeout', 30));

        return strtolower($method) === 'get'
            ? $request->get($path, $query)
            : $request->post($path, $this->prepare($payload));
    }

    /**
     * @return array<string, mixed>
     */
    private function decode(string $body): array
    {
        if ((bool) config('wema_payout.decrypt_response') && filled(config('wema_payout.encryption_key')) && filled(config('wema_payout.iv'))) {
            try {
                $body = AesCbc::decrypt($body, (string) config('wema_payout.encryption_key'), (string) config('wema_payout.iv'), (string) config('wema_payout.key_encoding', 'raw'));
            } catch (Throwable) {
                // Fall back to the raw body; the caller will report an invalid response.
            }
        }

        $json = json_decode($body, true);

        return is_array($json) ? $json : ['raw' => $body];
    }

    private function prepare(array $payload): array
    {
        $key = (string) config('wema_payout.encryption_key');
        $iv = (string) config('wema_payout.iv');
        if ($key === '' || $iv === '') {
            return $payload;
        }

        foreach ((array) config('wema_payout.encrypt_fields', []) as $field) {
            if (isset($payload[$field]) && is_scalar($payload[$field])) {
                $payload[$field] = AesCbc::encrypt((string) $payload[$field], $key, $iv, (string) config('wema_payout.key_encoding', 'raw'));
            }
        }

        return $payload;
    }

    private function normalise(array $response, string $fallbackReference): PayoutResult
    {
        $data = $this->firstData($response);
        $code = strtoupper((string) ($data['responseCode'] ?? $data['code'] ?? $response['responseCode'] ?? $response['code'] ?? ''));
        $status = strtolower((string) ($data['status'] ?? $data['transactionStatus'] ?? $response['status'] ?? $response['transactionStatus'] ?? ''));
        $message = (string) ($data['message'] ?? $data['responseMessage'] ?? $response['message'] ?? $response['responseMessage'] ?? '');
        $reference = (string) ($data['transactionReference'] ?? $data['reference'] ?? $data['sessionId'] ?? $response['transactionReference'] ?? $response['reference'] ?? $fallbackReference);

        $successCodes = ['00', '0', '200', 'SUCCESS', 'SUCCESSFUL', 'COMPLETED'];
        $failureCodes = ['01', '02', '03', '04', '05', '09', '400', '401', '403', '404', '422', 'FAILED', 'DECLINED', 'ERROR'];

        if (($response['success'] ?? false) === true || in_array($code, $successCodes, true) || in_array($status, ['successful', 'success', 'completed', '00'], true)) {
            return PayoutResult::successful($reference ?: $fallbackReference, $message ?: 'Transfer successful.', $this->redact($response), $code ?: null);
        }

        if ($status === 'reversed' || $code === 'REVERSED') {
            return PayoutResult::reversed($message ?: 'The bank reversed the transfer.', $this->redact($response), $code ?: null);
        }

        if (in_array($code, $failureCodes, true) || in_array($status, ['failed', 'declined', 'error'], true)) {
            return PayoutResult::failed($message ?: 'Transfer failed.', $this->redact($response), $code ?: null);
        }

        return PayoutResult::unknown($message ?: 'The bank did not return a final status.', $this->redact($response), $code ?: null);
    }

    /**
     * @return array<int, mixed>
     */
    private function rows(array $response, array $keys): array
    {
        foreach ($keys as $key) {
            if (isset($response[$key]) && is_array($response[$key])) {
                return array_is_list($response[$key]) ? $response[$key] : [$response[$key]];
            }
        }

        return array_is_list($response) ? $response : [];
    }

    /**
     * @return array<string, mixed>
     */
    private function firstData(array $response): array
    {
        foreach (['data', 'result', 'response'] as $key) {
            if (isset($response[$key]) && is_array($response[$key])) {
                return array_is_list($response[$key]) ? ($response[$key][0] ?? []) : $response[$key];
            }
        }

        return $response;
    }

    private function path(string $name): string
    {
        $path = (string) config("wema_payout.paths.{$name}");
        if ($path === '') {
            throw new PayoutProviderException("The Wema {$name} endpoint is not configured.", false, 'ENDPOINT_MISSING');
        }

        return $path;
    }

    private function forgetToken(): void
    {
        Cache::forget('wema:payout:token:'.md5(implode('|', [
            (string) config('wema_payout.base_url'),
            (string) config('wema_payout.username'),
            (string) config('wema_payout.vendor_id'),
        ])));
    }

    /**
     * Redact account numbers, tokens and passwords before anything is logged or stored.
     */
    public function redact(array $payload): array
    {
        $sensitive = ['password', 'token', 'accessToken', 'access_token', 'authorization', 'accountNumber', 'account_number', 'bvn'];
        $walk = function (array $node) use (&$walk, $sensitive) {
            foreach ($node as $key => $value) {
                if (is_array($value)) {
                    $node[$key] = $walk($value);
                    continue;
                }
                if (in_array(strtolower((string) $key), array_map('strtolower', $sensitive), true) && is_scalar($value)) {
                    $string = (string) $value;
                    $node[$key] = strlen($string) > 6 ? substr($string, 0, 3).'****'.substr($string, -2) : '****';
                }
            }

            return $node;
        };

        return $walk($payload);
    }
}
