<?php

namespace App\Console\Commands;

use App\Services\ReminderService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class DispatchReminders extends Command
{
    protected $signature = 'reminders:dispatch {--date= : Run for a specific date (Y-m-d)} {--dry-run : Count reminders without writing them}';

    protected $description = 'Queue compliant borrower repayment reminders for the configured schedule';

    public function handle(ReminderService $reminders): int
    {
        $date = $this->option('date') ? CarbonImmutable::parse($this->option('date')) : CarbonImmutable::today();
        $stats = $reminders->dispatch($date, (bool) $this->option('dry-run'));

        $this->table(['Scheduled', 'Skipped duplicates', 'In-app notifications'], [[
            $stats['scheduled'], $stats['skipped'], $stats['notifications'],
        ]]);
        $this->info('Reminder dispatch complete. External delivery is queued only; channels without providers are not marked as delivered.');

        return self::SUCCESS;
    }
}
