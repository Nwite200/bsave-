<?php

namespace App\Http\Controllers;

use App\Models\AlatPayWallet;
use App\Models\AlatPayWebhookEvent;
use App\Services\AlatPayClient;
use App\Services\AlatPayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Throwable;

class AlatPayWebhookController extends Controller
{
    public function __construct(
        private readonly AlatPayClient $client,
        private readonly AlatPayService $alatpay,
    ) {}

    public function __invoke(Request $request): JsonResponse
    {
        $raw = $request->getContent();
        $signature = $request->header('x-signature') ?? $request->header('X-Signature');
        $valid = $this->client->verifyWebhookSignature($raw, $signature);

        $payload = json_decode($raw, true);
        if (! is_array($payload)) {
            $payload = ['raw' => Str::limit($raw, 4000)];
        }

        $event = AlatPayWebhookEvent::create([
            'event_type' => $this->eventType($payload),
            'signature_valid' => $valid,
            'ip' => $request->ip(),
            'payload' => $payload,
            'headers' => $this->safeHeaders($request),
        ]);

        if (! $valid) {
            $event->forceFill(['error' => 'Invalid webhook signature'])->save();

            return response()->json(['status' => false, 'message' => 'Invalid signature'], 401);
        }

        $wallet = $this->findWallet($payload);
        if (! $wallet) {
            $event->forceFill(['processed_at' => now(), 'error' => 'No matching ALATPay wallet'])->save();

            // Acknowledge unknown events so ALATPay does not retry them forever.
            return response()->json(['status' => true, 'message' => 'Ignored']);
        }

        try {
            $result = $this->alatpay->syncWallet($wallet);
            $event->forceFill(['processed_at' => now()])->save();

            return response()->json(['status' => true, 'message' => 'Processed', 'data' => $result]);
        } catch (Throwable $error) {
            $event->forceFill(['error' => Str::limit($error->getMessage(), 500)])->save();

            // Let ALATPay retry; the sync is idempotent.
            return response()->json(['status' => false, 'message' => 'Processing failed'], 500);
        }
    }

    private function findWallet(array $payload): ?AlatPayWallet
    {
        $values = $this->collectValues($payload, [
            'staticaccountid', 'staticwalletid', 'walletid', 'static_account_id', 'static_wallet_id',
            'accountnumber', 'virtualbankaccountnumber', 'ngnvirtualbankaccountnumber',
        ]);

        if ($values === []) {
            return null;
        }

        $wallet = AlatPayWallet::whereIn('static_wallet_id', $values)->first();
        if ($wallet) {
            return $wallet;
        }

        return AlatPayWallet::whereIn('account_number', $values)->first();
    }

    /**
     * @param  array<int, string>  $keys
     * @return array<int, string>
     */
    private function collectValues(array $payload, array $keys): array
    {
        $found = [];
        $walk = function (array $node) use (&$walk, &$found, $keys) {
            foreach ($node as $key => $value) {
                if (is_array($value)) {
                    $walk($value);
                    continue;
                }
                if (is_scalar($value) && in_array(strtolower((string) $key), $keys, true)) {
                    $found[] = (string) $value;
                }
            }
        };
        $walk($payload);

        return array_values(array_unique(array_filter($found)));
    }

    private function eventType(array $payload): ?string
    {
        foreach (['event', 'eventType', 'event_type', 'type', 'notificationType'] as $key) {
            if (isset($payload[$key]) && is_scalar($payload[$key])) {
                return Str::limit((string) $payload[$key], 80);
            }
        }

        return null;
    }

    /**
     * @return array<string, string>
     */
    private function safeHeaders(Request $request): array
    {
        $allowed = ['content-type', 'user-agent', 'x-forwarded-for', 'cf-connecting-ip'];
        $headers = [];
        foreach ($allowed as $name) {
            $value = $request->header($name);
            if ($value) {
                $headers[$name] = Str::limit($value, 300);
            }
        }

        return $headers;
    }
}
