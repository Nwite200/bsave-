<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\LoanSchedule;
use App\Models\SystemSetting;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Log;

class ReminderService
{
    public function __construct(
        private readonly CommunicationService $communications,
        private readonly NotificationService $notifications,
    ) {}

    /**
     * @return array<string, int>
     */
    public function dispatch(?CarbonImmutable $date = null, bool $dryRun = false): array
    {
        $date = $date ?? CarbonImmutable::today();
        $offsets = config('lending.reminders.offsets', [7, 3, 1, 0, -1, -7, -14, -30]);
        $channels = SystemSetting::get('reminder_channels', ['in_app', 'email']);
        if (! is_array($channels)) {
            $channels = ['in_app', 'email'];
        }

        $stats = ['scheduled' => 0, 'skipped' => 0, 'notifications' => 0];

        foreach ($offsets as $offset) {
            $dueDate = $date->addDays($offset);
            $schedules = LoanSchedule::with(['loan.customer', 'loan'])
                ->whereDate('due_date', $dueDate)
                ->whereIn('status', ['pending', 'partial', 'overdue'])
                ->get();

            foreach ($schedules as $schedule) {
                $customer = $schedule->loan?->customer;
                if (! $customer || $customer->is_blacklisted) {
                    continue;
                }

                $template = $this->templateFor($offset);
                foreach ($channels as $channel) {
                    $dedupe = "reminder-{$schedule->id}-{$offset}-{$channel}";
                    $exists = \App\Models\CommunicationLog::where('dedupe_key', $dedupe)->exists();
                    if ($exists) {
                        $stats['skipped']++;

                        continue;
                    }
                    if ($dryRun) {
                        $stats['scheduled']++;

                        continue;
                    }

                    $variables = [
                        'name' => $customer->first_name,
                        'amount' => number_format((float) bcsub((string) $schedule->total_due, (string) $schedule->amount_paid, 2), 2),
                        'due_date' => $schedule->due_date->toFormattedDateString(),
                        'loan_reference' => $schedule->loan->reference,
                        'days' => abs($offset),
                    ];

                    if ($channel === 'in_app') {
                        $this->notifications->inApp(
                            $customer,
                            $offset >= 0 ? 'Upcoming repayment' : 'Repayment follow-up',
                            "Your instalment of ₦{$variables['amount']} for loan {$variables['loan_reference']} is ".($offset > 0 ? "due on {$variables['due_date']}" : ($offset === 0 ? 'due today' : "{$variables['days']} day(s) overdue")).'. If you have already paid, please disregard this message.',
                            'reminder',
                            ['loan_reference' => $schedule->loan->reference, 'due_date' => $schedule->due_date->toDateString()]
                        );
                        $stats['notifications']++;
                    }

                    $this->communications->send(
                        $customer,
                        $channel,
                        $template,
                        $variables,
                        $schedule->loan_id,
                        $dedupe
                    );
                    $stats['scheduled']++;
                }
            }
        }

        Log::info('Reminder dispatch completed', $stats + ['date' => $date->toDateString(), 'dry_run' => $dryRun]);

        return $stats;
    }

    private function templateFor(int $offset): string
    {
        return match (true) {
            $offset > 0 => 'reminder_before_due',
            $offset === 0 => 'reminder_due_today',
            $offset === -1 => 'reminder_overdue_1',
            $offset <= -30 => 'reminder_overdue_30',
            default => 'reminder_overdue',
        };
    }
}
