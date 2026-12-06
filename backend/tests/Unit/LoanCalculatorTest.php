<?php

namespace Tests\Unit;

use App\Services\LoanCalculator;
use Tests\TestCase;

class LoanCalculatorTest extends TestCase
{
    private LoanCalculator $calculator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->calculator = new LoanCalculator;
    }

    public function test_mandatory_one_hundred_thousand_six_month_example(): void
    {
        $quote = $this->calculator->quote('100000', 6, [
            'monthly_interest_rate' => '0.06',
            'insurance_rate' => '0.05',
            'annual_charge_rate' => '0.05',
            'security_deposit_rate' => '0.10',
        ], '2026-01-15');

        $this->assertSame('36000.00', $quote['interest_amount']);
        $this->assertSame('5000.00', $quote['insurance_amount']);
        $this->assertSame('143500.00', $quote['total_repayment']);
        $this->assertSame('2500.00', $quote['annual_charge_amount']);
        $this->assertSame('10000.00', $quote['security_deposit_amount']);
        $this->assertSame('23916.67', $quote['monthly_instalment']);
        $this->assertSame('90000.00', $quote['net_disbursement']);
        $this->assertSame('43500.00', $quote['total_cost']);
        $this->assertCount(6, $quote['schedule']);

        $scheduleTotal = '0.00';
        foreach ($quote['schedule'] as $row) {
            $scheduleTotal = bcadd($scheduleTotal, $row['total_due'], 2);
        }
        $this->assertSame('143500.00', $scheduleTotal);
        $this->assertSame('23916.65', $quote['final_instalment']);
        $this->assertSame('2026-01-15', $quote['schedule'][0]['due_date']);
        $this->assertSame('2026-06-15', $quote['schedule'][5]['due_date']);
    }

    public function test_schedule_components_reconcile_to_totals(): void
    {
        $quote = $this->calculator->quote('250000', 9);
        $sums = ['principal_due' => '0', 'interest_due' => '0', 'insurance_due' => '0', 'annual_charge_due' => '0'];

        foreach ($quote['schedule'] as $row) {
            foreach ($sums as $key => $_) {
                $sums[$key] = bcadd($sums[$key], $row[$key], 2);
            }
        }

        $this->assertSame('250000.00', $sums['principal_due']);
        $this->assertSame($quote['interest_amount'], $sums['interest_due']);
        $this->assertSame($quote['insurance_amount'], $sums['insurance_due']);
        $this->assertSame($quote['annual_charge_amount'], $sums['annual_charge_due']);
    }

    public function test_deposit_is_not_added_to_total_repayment(): void
    {
        $quote = $this->calculator->quote('100000', 6);
        $financeCost = bcadd(bcadd($quote['interest_amount'], $quote['insurance_amount'], 2), $quote['annual_charge_amount'], 2);

        $this->assertSame('43500.00', $financeCost);
        $this->assertSame('143500.00', $quote['total_repayment']);
        $this->assertSame('10000.00', $quote['security_deposit_amount']);
        $this->assertSame('153500.00', $quote['total_cash_repayment']);
    }

    public function test_zero_negative_and_missing_inputs_are_rejected(): void
    {
        foreach (['0', '-1', '-100000'] as $invalid) {
            try {
                $this->calculator->quote($invalid, 6);
                $this->fail("Expected invalid principal {$invalid} to fail.");
            } catch (\InvalidArgumentException $e) {
                $this->assertNotEmpty($e->getMessage());
            }
        }

        $this->expectException(\InvalidArgumentException::class);
        $this->calculator->quote('100000', 0);
    }

    public function test_unusually_large_input_is_rejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->calculator->quote('999999999999', 6);
    }
}
