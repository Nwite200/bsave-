<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\AlatPayException;
use App\Http\Controllers\Controller;
use App\Models\AlatPayCollection;
use App\Models\AlatPayWallet;
use App\Services\AlatPayService;
use Illuminate\Http\JsonResponse;

class AdminAlatPayController extends Controller
{
    public function __construct(private readonly AlatPayService $alatpay) {}

    public function index(): JsonResponse
    {
        $wallets = AlatPayWallet::with(['customer', 'collections'])->latest()->limit(200)->get();
        $collections = AlatPayCollection::with(['customer', 'transaction'])->latest('paid_at')->limit(50)->get();

        return response()->json([
            'config' => [
                'enabled' => $this->alatpay->enabled(),
                'configured' => $this->alatpay->configured(),
                'mock' => $this->alatpay->mock(),
                'bank_name' => (string) config('alatpay.bank_name', 'Wema Bank'),
                'webhook_url' => (string) config('alatpay.webhook_url'),
            ],
            'summary' => [
                'wallets' => AlatPayWallet::count(),
                'active_wallets' => AlatPayWallet::where('status', 'active')->count(),
                'pending_wallets' => AlatPayWallet::where('status', 'otp_pending')->count(),
                'total_collected' => bcadd((string) AlatPayCollection::whereNotNull('credited_at')->sum('amount'), '0', 2),
                'collections' => AlatPayCollection::count(),
                'last_collection_at' => AlatPayCollection::max('paid_at'),
                'last_sync_at' => AlatPayWallet::max('last_synced_at'),
            ],
            'data' => $wallets->map(fn (AlatPayWallet $wallet) => $this->alatpay->presentForAdmin($wallet)),
            'collections' => $collections->map(fn (AlatPayCollection $collection) => $this->alatpay->presentCollection($collection) + [
                'customer' => $collection->customer ? [
                    'reference' => $collection->customer->reference,
                    'full_name' => $collection->customer->full_name,
                ] : null,
            ]),
        ]);
    }

    public function syncAll(): JsonResponse
    {
        try {
            $result = $this->alatpay->syncAll();
        } catch (AlatPayException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json([
            'message' => $result['credited'] > 0
                ? "{$result['credited']} new collection(s) credited."
                : 'No new collections found.',
            'data' => $result,
        ]);
    }

    public function syncWallet(AlatPayWallet $wallet): JsonResponse
    {
        try {
            $result = $this->alatpay->syncWallet($wallet);
        } catch (AlatPayException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json([
            'message' => $result['credited'] > 0
                ? "{$result['credited']} new collection(s) credited."
                : 'No new collections found.',
            'data' => $result,
        ]);
    }
}
