<?php

namespace App\Console\Commands;

use App\Models\AlatPayWallet;
use App\Services\AlatPayService;
use Illuminate\Console\Command;

class SyncAlatPayCollections extends Command
{
    protected $signature = 'alatpay:sync {--wallet= : Sync one ALATPay wallet id}';

    protected $description = 'Reconcile ALATPay static-wallet collections into customer wallets';

    public function handle(AlatPayService $alatpay): int
    {
        if (! $alatpay->enabled()) {
            $this->warn('ALATPay is not enabled or not configured.');

            return self::SUCCESS;
        }

        if ($walletId = $this->option('wallet')) {
            $wallet = AlatPayWallet::find($walletId);
            if (! $wallet) {
                $this->error("No ALATPay wallet with id {$walletId}.");

                return self::FAILURE;
            }

            $result = $alatpay->syncWallet($wallet);
            $this->info("Credited {$result['credited']} collection(s), ₦{$result['amount']}.");

            return self::SUCCESS;
        }

        $result = $alatpay->syncAll();
        $this->info("Checked {$result['wallet']} wallet(s): credited {$result['credited']} collection(s), ₦{$result['amount']}, {$result['failed']} failure(s).");

        return self::SUCCESS;
    }
}
