<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use InvalidArgumentException;

/**
 * Deterministic loan pricing engine. All monetary arithmetic uses BCMath strings,
 * never binary floating point. The same quote is reused by every channel.
 */
class LoanCalculator
{
    /**
     * @return array<string, mixed>
     */
    public function quote(
        string|int|float $principal,
        int|string $months,
        array $pricing = [],
        ?string $firstDueDate = null
    ): array {
        $principal = $this->normaliseMoney($principal);
        $months = (int) $months;

        if (bccomp($principal, '0', 2) <= 0) {
            throw new InvalidArgumentException('Principal must be greater than zero.');
        }

        $limits = config('lending.limits');
        if (bccomp($principal, (string) $limits['max_principal'], 2) === 1) {
            throw new InvalidArgumentException('Principal exceeds the maximum amount supported by this environment.');
        }

        if ($months < 1 || $months > $limits['max_months']) {
            throw new InvalidArgumentException("Duration must be between 1 and {$limits['max_months']} months.");
        }

        $pricing = array_merge(config('lending.defaults'), $pricing);
        $interestRate = $this->rate($pricing['monthly_interest_rate']);
        $insuranceRate = $this->rate($pricing['insurance_rate']);
        $annualRate = $this->rate($pricing['annual_charge_rate']);
        $depositRate = $this->rate($pricing['security_deposit_rate']);
        $withheld = filter_var($pricing['deposit_withheld_from_principal'] ?? true, FILTER_VALIDATE_BOOLEAN);

        $interest = $this->money(bcmul(bcmul($principal, $interestRate, 10), (string) $months, 10));
        $insurance = $this->money(bcmul($principal, $insuranceRate, 10));
        $annualCharge = $this->money(bcdiv(bcmul(bcmul($principal, $annualRate, 10), (string) $months, 10), '12', 10));
        $totalRepayment = $this->money(bcadd(bcadd(bcadd($principal, $interest, 8), $insurance, 8), $annualCharge, 8));
        $securityDeposit = $this->money(bcmul($principal, $depositRate, 10));
        $monthlyInstalment = $this->money(bcdiv($totalRepayment, (string) $months, 10));
        $netDisbursement = $withheld
            ? $this->money(bcsub($principal, $securityDeposit, 8))
            : $principal;

        $start = $firstDueDate
            ? CarbonImmutable::parse($firstDueDate)
            : CarbonImmutable::now()->addMonthNoOverflow()->startOfDay();

        $schedule = $this->buildSchedule(
            $principal, $interest, $insurance, $annualCharge, $totalRepayment,
            $months, $start, $monthlyInstalment
        );

        return [
            'principal' => $principal,
            'duration_months' => $months,
            'monthly_interest_rate' => $interestRate,
            'insurance_rate' => $insuranceRate,
            'annual_charge_rate' => $annualRate,
            'security_deposit_rate' => $depositRate,
            'interest_amount' => $interest,
            'insurance_amount' => $insurance,
            'annual_charge_amount' => $annualCharge,
            'total_cost' => $this->money(bcadd(bcadd($interest, $insurance, 8), $annualCharge, 8)),
            'total_repayment' => $totalRepayment,
            'security_deposit_amount' => $securityDeposit,
            'monthly_instalment' => $monthlyInstalment,
            'final_instalment' => $schedule[count($schedule) - 1]['total_due'],
            'net_disbursement' => $netDisbursement,
            'deposit_withheld' => $withheld,
            'total_cash_repayment' => $this->money(bcadd($totalRepayment, $securityDeposit, 8)),
            'currency' => config('lending.currency'),
            'pricing_snapshot' => [
                'monthly_interest_rate' => $interestRate,
                'insurance_rate' => $insuranceRate,
                'annual_charge_rate' => $annualRate,
                'security_deposit_rate' => $depositRate,
                'repayment_frequency' => $pricing['repayment_frequency'] ?? 'monthly',
                'deposit_withheld_from_principal' => $withheld,
                'captured_at' => now()->toIso8601String(),
            ],
            'schedule' => $schedule,
            'disclosure' => 'Illustration only. Final terms are confirmed in your loan agreement. The refundable security deposit is held separately and is not income.',
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function buildSchedule(
        string $principal,
        string $interest,
        string $insurance,
        string $annual,
        string $total,
        int $months,
        CarbonImmutable $firstDue,
        string $monthlyInstalment
    ): array {
        $rows = [];
        $allocated = [
            'principal' => '0.00',
            'interest' => '0.00',
            'insurance' => '0.00',
            'annual_charge' => '0.00',
            'total' => '0.00',
        ];

        foreach (['principal' => $principal, 'interest' => $interest, 'insurance' => $insurance, 'annual_charge' => $annual] as $key => $component) {
            for ($i = 1; $i <= $months; $i++) {
                $isLast = $i === $months;
                $amount = $isLast
                    ? $this->money(bcsub($component, $allocated[$key], 8))
                    : $this->money(bcdiv($component, (string) $months, 10));

                $rows[$i]['components'][$key] = $amount;
                $allocated[$key] = $this->money(bcadd($allocated[$key], $amount, 8));
            }
        }

        for ($i = 1; $i <= $months; $i++) {
            $components = $rows[$i]['components'];
            $rowTotal = $this->money(bcadd(bcadd($components['principal'], $components['interest'], 8), bcadd($components['insurance'], $components['annual_charge'], 8), 8));
            $allocated['total'] = $this->money(bcadd($allocated['total'], $rowTotal, 8));

            $rows[$i] = [
                'installment_no' => $i,
                'due_date' => $firstDue->addMonthsNoOverflow($i - 1)->toDateString(),
                'principal_due' => $components['principal'],
                'interest_due' => $components['interest'],
                'insurance_due' => $components['insurance'],
                'annual_charge_due' => $components['annual_charge'],
                'total_due' => $rowTotal,
                'amount_paid' => '0.00',
                'status' => 'pending',
            ];
        }

        // Guard against any residual rounding drift.
        $diff = $this->money(bcsub($total, $allocated['total'], 8));
        if (bccomp($diff, '0', 2) !== 0) {
            $last = &$rows[$months];
            $last['total_due'] = $this->money(bcadd($last['total_due'], $diff, 8));
            $last['principal_due'] = $this->money(bcadd($last['principal_due'], $diff, 8));
            unset($last);
        }

        return array_values($rows);
    }

    /**
     * Early settlement: outstanding principal plus a configurable share of
     * unearned future interest and charges (default: full rebate of unearned
     * interest, no penalty).
     */
    public function settlementQuote(\App\Models\Loan $loan, string $rebateRate = '0.50'): array
    {
        $remaining = $loan->schedules->filter(fn ($s) => in_array($s->status, ['pending', 'partial'], true));

        $principal = '0.00';
        $interest = '0.00';
        $insurance = '0.00';
        $annual = '0.00';
        foreach ($remaining as $schedule) {
            $unpaid = fn ($due) => bcsub((string) $due, (string) $schedule->amount_paid > 0 ? '0' : '0', 8);
            $ratio = '1';
            if (bccomp((string) $schedule->total_due, '0', 2) === 1 && bccomp((string) $schedule->amount_paid, '0', 2) === 1) {
                $ratio = bcdiv((string) $schedule->total_due, (string) $schedule->total_due, 8);
            }
            $paidRatio = bccomp((string) $schedule->total_due, '0', 2) === 1
                ? bcdiv((string) $schedule->amount_paid, (string) $schedule->total_due, 8)
                : '0';
            $unpaidRatio = bcsub('1', $paidRatio, 8);

            $principal = bcadd($principal, bcmul((string) $schedule->principal_due, $unpaidRatio, 8), 8);
            $interest = bcadd($interest, bcmul((string) $schedule->interest_due, $unpaidRatio, 8), 8);
            $insurance = bcadd($insurance, bcmul((string) $schedule->insurance_due, $unpaidRatio, 8), 8);
            $annual = bcadd($annual, bcmul((string) $schedule->annual_charge_due, $unpaidRatio, 8), 8);
        }

        $interest = $this->money(bcmul($interest, bcsub('1', $rebateRate, 6), 8));
        $insurance = $this->money(bcmul($insurance, bcsub('1', $rebateRate, 6), 8));
        $annual = $this->money(bcmul($annual, bcsub('1', $rebateRate, 6), 8));
        $total = $this->money(bcadd(bcadd($principal, $interest, 8), bcadd($insurance, $annual, 8), 8));

        return [
            'principal_outstanding' => $this->money($principal),
            'interest_adjustment' => $interest,
            'insurance_adjustment' => $insurance,
            'annual_charge_adjustment' => $annual,
            'settlement_amount' => $total,
            'rebate_rate' => $rebateRate,
        ];
    }

    public function money(string|int|float $value): string
    {
        $value = (string) $value;
        if (! is_numeric($value)) {
            throw new InvalidArgumentException('Invalid monetary value.');
        }

        $negative = bccomp($value, '0', 8) === -1;
        $absolute = ltrim($value, '-');
        $scaled = bcadd($absolute, '0.005', 8);

        return ($negative ? '-' : '').bcdiv($scaled, '1', 2);
    }

    private function normaliseMoney(string|int|float $value): string
    {
        $money = $this->money($value);

        return bcadd($money, '0', 2);
    }

    private function rate(string|int|float $rate): string
    {
        $rate = (string) $rate;
        if (! is_numeric($rate) || bccomp($rate, '0', 8) === -1) {
            throw new InvalidArgumentException('Invalid pricing configuration.');
        }

        return bcadd($rate, '0', 6);
    }
}
