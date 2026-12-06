<?php

namespace App\Console\Commands;

use App\Models\Loan;
use App\Services\RepaymentService;
use Illuminate\Console\Command;

class RefreshLoanStatuses extends Command
{
    protected $signature = 'loans:refresh-statuses';

    protected $description = 'Recompute scheduled and loan statuses from posted payment records';

    public function handle(RepaymentService $repayments): int
    {
        $count = 0;
        Loan::whereIn('status', Loan::ACTIVE_STATUSES)->chunkById(100, function ($loans) use ($repayments, &$count) {
            foreach ($loans as $loan) {
                $repayments->recompute($loan);
                $count++;
            }
        });

        $this->info("Refreshed {$count} active loans.");

        return self::SUCCESS;
    }
}
