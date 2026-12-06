<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\LoanApproval;
use App\Models\LoanProduct;
use App\Models\LoanSchedule;
use App\Models\SecurityDeposit;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LoanApplicationService
{
    public function __construct(
        private readonly LoanCalculator $calculator,
        private readonly AuditLogger $audit,
        private readonly CommunicationService $communications,
    ) {}

    public function quoteForProduct(LoanProduct $product, string $principal, int $months, ?string $firstDueDate = null): array
    {
        if (bccomp($principal, (string) $product->min_amount, 2) === -1) {
            throw ValidationException::withMessages(['principal' => 'Amount is below this product minimum.']);
        }
        if (bccomp($principal, (string) $product->max_amount, 2) === 1) {
            throw ValidationException::withMessages(['principal' => 'Amount exceeds this product maximum.']);
        }
        if ($months < $product->min_duration_months || $months > $product->max_duration_months) {
            throw ValidationException::withMessages(['duration_months' => 'Duration is outside the product range.']);
        }

        $pricing = array_merge($product->pricing(), [
            'deposit_withheld_from_principal' => (bool) SystemSetting::get('deposit_withheld_from_principal', true),
        ]);

        return $this->calculator->quote($principal, $months, $pricing, $firstDueDate);
    }

    public function submit(Customer $customer, array $data): LoanApplication
    {
        $product = LoanProduct::where('id', $data['loan_product_id'])->where('is_active', true)->firstOrFail();
        $quote = $this->quoteForProduct($product, (string) $data['principal'], (int) $data['duration_months'], $data['requested_first_due_date'] ?? null);

        if ($customer->kyc_status !== 'verified') {
            $status = 'pending_kyc';
        } else {
            $status = 'submitted';
        }

        $application = DB::transaction(function () use ($customer, $product, $data, $quote, $status) {
            return LoanApplication::create([
                'reference' => LoanApplication::nextReference(),
                'customer_id' => $customer->id,
                'loan_product_id' => $product->id,
                'product_name' => $product->name,
                'category' => $product->category,
                'principal' => $quote['principal'],
                'duration_months' => $quote['duration_months'],
                'purpose' => $data['purpose'] ?? null,
                'status' => $status,
                'is_test' => true,
                'pricing_snapshot' => $quote['pricing_snapshot'],
                'interest_amount' => $quote['interest_amount'],
                'insurance_amount' => $quote['insurance_amount'],
                'annual_charge_amount' => $quote['annual_charge_amount'],
                'total_repayment' => $quote['total_repayment'],
                'security_deposit_amount' => $quote['security_deposit_amount'],
                'monthly_instalment' => $quote['monthly_instalment'],
                'net_disbursement' => $quote['net_disbursement'],
                'requested_first_due_date' => $data['requested_first_due_date'] ?? null,
                'guarantor_id' => $data['guarantor_id'] ?? null,
                'business_id' => $data['business_id'] ?? null,
                'submitted_at' => now(),
                'metadata' => [
                    'quote' => $quote,
                    'environment' => 'simulation',
                    'submitted_ip' => request()->ip(),
                ],
            ]);
        });

        $this->audit->record('application.submitted', "Application {$application->reference} submitted", $application);
        $this->communications->send($customer, 'in_app', 'application_received', [
            'name' => $customer->first_name,
            'reference' => $application->reference,
        ], null, "application-received-{$application->id}");

        return $application;
    }

    public function approve(LoanApplication $application, User $approver, ?string $notes = null): LoanApplication
    {
        if (! $application->isPending()) {
            throw ValidationException::withMessages(['status' => 'Only pending applications can be approved.']);
        }

        if ($application->assigned_officer_id === $approver->id) {
            throw ValidationException::withMessages(['approver' => 'Maker-checker control: the assigned officer cannot approve their own application.']);
        }

        if ($application->customer->kyc_status !== 'verified') {
            throw ValidationException::withMessages(['kyc' => 'KYC must be verified before approval.']);
        }

        DB::transaction(function () use ($application, $approver, $notes) {
            $old = $application->status;
            $application->update([
                'status' => 'awaiting_acceptance',
                'decision_at' => now(),
                'decision_notes' => $notes,
            ]);

            LoanApproval::create([
                'loan_application_id' => $application->id,
                'level' => 1,
                'approver_id' => $approver->id,
                'decision' => 'approved',
                'notes' => $notes,
                'decided_at' => now(),
            ]);

            $this->audit->record('application.approved', "Application {$application->reference} approved", $application, ['status' => $old], ['status' => 'awaiting_acceptance']);
        });

        $this->communications->send($application->customer, 'in_app', 'application_approved', [
            'name' => $application->customer->first_name,
            'reference' => $application->reference,
        ], null, "application-approved-{$application->id}");

        return $application->fresh();
    }

    public function reject(LoanApplication $application, User $approver, string $reason): LoanApplication
    {
        if (! $application->isPending()) {
            throw ValidationException::withMessages(['status' => 'Only pending applications can be rejected.']);
        }

        $old = $application->status;
        $application->update([
            'status' => 'rejected',
            'decision_at' => now(),
            'rejection_reason' => $reason,
        ]);

        LoanApproval::create([
            'loan_application_id' => $application->id,
            'level' => 1,
            'approver_id' => $approver->id,
            'decision' => 'rejected',
            'notes' => $reason,
            'decided_at' => now(),
        ]);

        $this->audit->record('application.rejected', "Application {$application->reference} rejected", $application, ['status' => $old], ['status' => 'rejected', 'reason' => $reason]);

        return $application->fresh();
    }

    public function acceptAgreement(LoanApplication $application): Loan
    {
        if ($application->status !== 'awaiting_acceptance') {
            throw ValidationException::withMessages(['status' => 'This application is not awaiting acceptance.']);
        }

        return DB::transaction(function () use ($application) {
            $application->update([
                'status' => 'awaiting_disbursement',
                'agreement_reference' => 'AGR-'.$application->reference,
                'agreement_accepted_at' => now(),
            ]);

            $loan = Loan::create([
                'reference' => Loan::nextReference(),
                'loan_application_id' => $application->id,
                'customer_id' => $application->customer_id,
                'loan_product_id' => $application->loan_product_id,
                'principal' => $application->principal,
                'pricing_snapshot' => $application->pricing_snapshot,
                'interest_amount' => $application->interest_amount,
                'insurance_amount' => $application->insurance_amount,
                'annual_charge_amount' => $application->annual_charge_amount,
                'total_repayment' => $application->total_repayment,
                'security_deposit_amount' => $application->security_deposit_amount,
                'monthly_instalment' => $application->monthly_instalment,
                'amount_disbursed' => 0,
                'total_paid' => 0,
                'outstanding_balance' => $application->total_repayment,
                'status' => 'awaiting_disbursement',
                'is_test' => true,
                'environment' => 'simulation',
                'approved_by' => $application->approvals()->where('decision', 'approved')->latest()->value('approver_id'),
                'first_due_date' => $application->requested_first_due_date ?? now()->addMonthNoOverflow()->toDateString(),
                'maturity_date' => now()->addMonthsNoOverflow((int) $application->duration_months)->toDateString(),
            ]);

            $quote = $this->calculator->quote(
                $application->principal,
                $application->duration_months,
                $application->pricing_snapshot,
                $loan->first_due_date?->toDateString()
            );
            foreach ($quote['schedule'] as $row) {
                LoanSchedule::create(array_merge($row, ['loan_id' => $loan->id]));
            }

            SecurityDeposit::create([
                'reference' => 'BSD-'.$loan->reference,
                'loan_id' => $loan->id,
                'customer_id' => $loan->customer_id,
                'amount_required' => $loan->security_deposit_amount,
                'amount_collected' => 0,
                'status' => 'pending',
            ]);

            $this->audit->record('application.accepted', "Agreement accepted for {$application->reference}", $application);
            $this->communications->send($application->customer, 'in_app', 'agreement_accepted', [
                'reference' => $application->reference,
            ], $loan->id, "agreement-accepted-{$application->id}");

            return $loan;
        });
    }
}
