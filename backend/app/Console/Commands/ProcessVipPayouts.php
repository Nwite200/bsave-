<?php

namespace App\Console\Commands;

use App\Services\VipInvestmentService;
use Illuminate\Console\Command;

class ProcessVipPayouts extends Command
{
    protected $signature = 'vip:payouts {--as-of= : Process payouts due on this date instead of now}';

    protected $description = 'Pay due VIP Investment monthly returns and release maturing principal';

    public function handle(VipInvestmentService $investments): int
    {
        if (! $investments->enabled()) {
            $this->warn('VIP Investment is disabled in this environment.');

            return self::SUCCESS;
        }

        $result = $investments->processDue($this->option('as-of'));

        $this->info("Processed {$result['payouts']} payout(s) across {$result['investments']} investment(s), totalling ₦{$result['amount']}.");

        return self::SUCCESS;
    }
}
