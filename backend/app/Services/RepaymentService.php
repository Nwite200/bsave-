<?php

namespace App\Services;

use App\Models\Loan;
use App\Models\LoanSchedule;
use App\Models\LoanTransaction;
use App\Models\LedgerTransaction;
use App\Models\PaymentRecord;
use App\Models\RepaymentAllocation;
use App\Models\SecurityDeposit;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RepaymentService
{
    public function __construct(
        private readonly LedgerService $ledger,
        private readonly AuditLogger $audit,
        private readonly NotificationService $notifications,
        private readonly CommunicationService $communications,
        private readonly LoanCalculator $calculator,
    ) {}

    /**
     * Confirm a payment atomically. The idempotency key guarantees repeated
     * provider callbacks or double-clicks cannot post the same money twice.
     *
     * @return array{payment: PaymentRecord, was_existing: bool}
     */
    public function confirm(Loan $loan, array $data, ?User $user = null): array
    {
        $amount = $this->calculator->money((string) $data['amount']);
        $idempotencyKey = (string) $data['idempotency_key'];

        if (bccomp($amount, '0', 2) !== 1) {
            throw ValidationException::withMessages(['amount' => 'Payment amount must be greater than zero.']);
        }

        return DB::transaction(function () use ($loan, $amount, $idempotencyKey, $data, $user) {
            $loan = Loan::whereKey($loan->id)->lockForUpdate()->firstOrFail();

            $existing = PaymentRecord::where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                return ['payment' => $existing->load(['allocations', 'loan', 'customer']), 'was_existing' => true];
            }

            if (! $loan->isActive()) {
                throw ValidationException::withMessages(['loan' => 'Only active loans can receive repayments.']);
            }

            if (bccomp($amount, (string) $loan->outstanding_balance, 2) === 1) {
                throw ValidationException::withMessages(['amount' => 'Payment exceeds the outstanding balance of ₦'.number_format((float) $loan->outstanding_balance, 2).'.']);
            }

            $payment = PaymentRecord::create([
                'loan_id' => $loan->id,
                'customer_id' => $loan->customer_id,
                'reference' => 'BSPAY-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'idempotency_key' => $idempotencyKey,
                'amount' => $amount,
                'method' => $data['method'] ?? 'transfer',
                'status' => 'confirmed',
                'provider' => $data['provider'] ?? 'manual',
                'provider_reference' => $data['provider_reference'] ?? null,
                'paid_at' => $data['paid_at'] ?? now(),
                'confirmed_by' => $user?->id,
                'confirmed_at' => now(),
                'receipt_number' => 'RCP-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'notes' => $data['notes'] ?? null,
                'is_test' => (bool) $loan->is_test,
                'metadata' => ['recorded_via' => $user ? 'staff' : 'system', 'environment' => $loan->environment],
            ]);

            $remaining = $amount;
            $schedules = $loan->schedules()
                ->whereIn('status', ['pending', 'partial', 'overdue'])
                ->orderBy('due_date')->lockForUpdate()->get();

            foreach ($schedules as $schedule) {
                if (bccomp($remaining, '0', 2) !== 1) {
                    break;
                }

                $scheduleDue = bcsub((string) $schedule->total_due, (string) $schedule->amount_paid, 2);
                if (bccomp($scheduleDue, '0', 2) !== 1) {
                    continue;
                }

                $apply = bccomp($remaining, $scheduleDue, 2) === 1 ? $scheduleDue : $remaining;

                foreach ($this->allocateComponents($schedule, $apply) as $component => $componentAmount) {
                    if (bccomp($componentAmount, '0', 2) === 1) {
                        RepaymentAllocation::create([
                            'payment_record_id' => $payment->id,
                            'loan_schedule_id' => $schedule->id,
                            'component' => $component,
                            'amount' => $componentAmount,
                        ]);
                    }
                }

                $newPaid = bcadd((string) $schedule->amount_paid, $apply, 2);
                $fullyPaid = bccomp($newPaid, (string) $schedule->total_due, 2) >= 0;
                $schedule->update([
                    'amount_paid' => $newPaid,
                    'status' => $fullyPaid ? 'paid' : 'partial',
                    'paid_at' => $fullyPaid ? now() : null,
                ]);
                $remaining = bcsub($remaining, $apply, 2);
            }

            $totalPaid = bcadd((string) $loan->total_paid, $amount, 2);
            $outstanding = bcsub((string) $loan->total_repayment, $totalPaid, 2);
            if (bccomp($outstanding, '0', 2) === -1) {
                $outstanding = '0.00';
            }
            $completed = bccomp($outstanding, '0', 2) === 0;

            $loan->update([
                'total_paid' => $this->calculator->money($totalPaid),
                'outstanding_balance' => $this->calculator->money($outstanding),
                'status' => $completed ? 'completed' : 'partially_repaid',
                'closed_at' => $completed ? now() : null,
            ]);

            app(\App\Models\LoanTransaction::class)->create([
                'loan_id' => $loan->id,
                'customer_id' => $loan->customer_id,
                'type' => 'repayment',
                'amount' => $amount,
                'reference' => 'LTX-'.Str::upper(Str::random(10)),
                'idempotency_key' => 'payment-transaction-'.$payment->id,
                'provider' => $payment->provider,
                'provider_reference' => $payment->provider_reference,
                'status' => 'posted',
                'posted_by' => $user?->id,
                'posted_at' => now(),
                'metadata' => ['payment_reference' => $payment->reference],
            ]);

            $this->ledger->recordRepayment($payment);

            if ($completed) {
                $deposit = $loan->securityDeposit;
                if ($deposit && $deposit->status === 'held') {
                    $deposit->update(['status' => 'refund_pending']);
                }
            }

            $this->notifications->inApp(
                $loan->customer,
                'Payment received',
                'We recorded ₦'.number_format((float) $amount, 2).' against loan '.$loan->reference.'. Receipt: '.$payment->receipt_number.'.',
                'payment',
                ['loan_reference' => $loan->reference, 'receipt' => $payment->receipt_number]
            );

            $this->communications->send($loan->customer, 'in_app', 'payment_received', [
                'name' => $loan->customer->first_name,
                'amount' => number_format((float) $amount, 2),
                'reference' => $loan->reference,
                'receipt' => $payment->receipt_number,
            ], $loan->id, 'payment-received-'.$payment->id);

            $this->audit->record('payment.confirmed', "Payment {$payment->reference} confirmed for {$loan->reference}", $payment, [], [
                'amount' => $amount,
                'outstanding_after' => $loan->outstanding_balance,
            ]);

            return ['payment' => $payment->fresh(['allocations', 'loan', 'customer']), 'was_existing' => false];
        });
    }

    /**
     * Split a payment across a schedule in a deterministic order.
     *
     * @return array<string, string>
     */
    private function allocateComponents(LoanSchedule $schedule, string $amount): array
    {
        $alreadyPaid = (string) $schedule->amount_paid;
        $order = [
            'interest' => (string) $schedule->interest_due,
            'insurance' => (string) $schedule->insurance_due,
            'annual_charge' => (string) $schedule->annual_charge_due,
            'principal' => (string) $schedule->principal_due,
        ];

        $allocations = [];
        $remaining = $amount;
        $paidCursor = $alreadyPaid;

        foreach ($order as $component => $due) {
            $componentRemaining = bcsub($due, bccomp($paidCursor, $due, 2) === 1 ? $due : $paidCursor, 2);
            if (bccomp($paidCursor, $due, 2) === 1) {
                $paidCursor = bcsub($paidCursor, $due, 2);
                $allocations[$component] = '0.00';

                continue;
            }
            $paidCursor = '0.00';

            if (bccomp($remaining, '0', 2) !== 1) {
                $allocations[$component] = '0.00';

                continue;
            }

            $apply = bccomp($remaining, $componentRemaining, 2) === 1 ? $componentRemaining : $remaining;
            $allocations[$component] = $apply;
            $remaining = bcsub($remaining, $apply, 2);
        }

        return $allocations;
    }

    public function reverse(PaymentRecord $payment, User $user, string $reason): PaymentRecord
    {
        if ($payment->status === 'reversed') {
            throw ValidationException::withMessages(['payment' => 'This payment has already been reversed.']);
        }

        return DB::transaction(function () use ($payment, $user, $reason) {
            $payment = PaymentRecord::whereKey($payment->id)->lockForUpdate()->firstOrFail();
            $loan = $payment->loan;

            $payment->update(['status' => 'reversed', 'notes' => trim($payment->notes.' | Reversed: '.$reason)]);

            LoanTransaction::create([
                'loan_id' => $loan->id,
                'customer_id' => $loan->customer_id,
                'type' => 'payment_reversal',
                'amount' => $payment->amount,
                'reference' => 'LTX-'.Str::upper(Str::random(10)),
                'idempotency_key' => 'payment-reversal-'.$payment->id,
                'status' => 'posted',
                'posted_by' => $user->id,
                'posted_at' => now(),
                'notes' => $reason,
                'metadata' => ['payment_reference' => $payment->reference],
            ]);

            $ledgerTransaction = \App\Models\LedgerTransaction::where('source_type', PaymentRecord::class)
                ->where('source_id', $payment->id)->first();
            if ($ledgerTransaction) {
                $this->ledger->reverse($ledgerTransaction, $reason);
            }

            $this->recompute($loan);
            $this->audit->record('payment.reversed', "Payment {$payment->reference} reversed", $payment, [], ['reason' => $reason]);

            return $payment->fresh();
        });
    }

    public function recompute(Loan $loan): Loan
    {
        $confirmedPaymentIds = $loan->payments()->where('status', 'confirmed')->pluck('id');
        $allocations = RepaymentAllocation::whereIn('payment_record_id', $confirmedPaymentIds)
            ->selectRaw('loan_schedule_id, SUM(amount) as total')
            ->groupBy('loan_schedule_id')
            ->pluck('total', 'loan_schedule_id');

        foreach ($loan->schedules as $schedule) {
            $paid = (string) ($allocations[$schedule->id] ?? '0');
            $paid = $this->calculator->money($paid);
            $status = 'pending';
            if (bccomp($paid, '0', 2) === 1) {
                $status = bccomp($paid, (string) $schedule->total_due, 2) >= 0 ? 'paid' : 'partial';
            }
            if (in_array($status, ['pending', 'partial'], true) && $schedule->due_date->isPast()) {
                $status = 'overdue';
            }
            $schedule->update([
                'amount_paid' => $paid,
                'status' => $status,
                'paid_at' => $status === 'paid' ? ($schedule->paid_at ?? now()) : null,
            ]);
        }

        $totalPaid = $this->calculator->money((string) $loan->payments()->where('status', 'confirmed')->sum('amount'));
        $outstanding = bcsub((string) $loan->total_repayment, $totalPaid, 2);
        if (bccomp($outstanding, '0', 2) === -1) {
            $outstanding = '0.00';
        }

        $hasOverdue = $loan->schedules()->where('status', 'overdue')->exists();
        $status = bccomp($outstanding, '0', 2) === 0
            ? 'completed'
            : ($hasOverdue ? 'overdue' : (bccomp($totalPaid, '0', 2) === 1 ? 'partially_repaid' : 'active'));

        $loan->update([
            'total_paid' => $totalPaid,
            'outstanding_balance' => $this->calculator->money($outstanding),
            'status' => $status,
            'closed_at' => $status === 'completed' ? ($loan->closed_at ?? now()) : null,
        ]);

        if ($status === 'completed') {
            $deposit = $loan->securityDeposit;
            if ($deposit && $deposit->status === 'held') {
                $deposit->update(['status' => 'refund_pending']);
            }
        }

        return $loan->fresh();
    }

    public function refundDeposit(SecurityDeposit $deposit, User $user, string $reference): SecurityDeposit
    {
        if (! in_array($deposit->status, ['held', 'refund_pending'], true)) {
            throw ValidationException::withMessages(['deposit' => 'Only held deposits can be refunded.']);
        }
        if (bccomp((string) $deposit->amount_collected, '0', 2) !== 1) {
            throw ValidationException::withMessages(['deposit' => 'No collected amount to refund.']);
        }

        return DB::transaction(function () use ($deposit, $user, $reference) {
            $this->ledger->recordDepositRefund($deposit);
            $deposit->update([
                'status' => 'refunded',
                'refunded_at' => now(),
                'refund_reference' => $reference,
            ]);
            $this->audit->record('deposit.refunded', "Security deposit {$deposit->reference} refunded", $deposit, [], ['reference' => $reference]);

            return $deposit->fresh();
        });
    }
}
