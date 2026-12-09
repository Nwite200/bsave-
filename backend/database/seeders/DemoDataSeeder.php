<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Complaint;
use App\Models\ContactMessage;
use App\Models\Customer;
use App\Models\CustomerKycRecord;
use App\Models\Guarantor;
use App\Models\InsuranceRecord;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\LoanProduct;
use App\Models\LoanTransaction;
use App\Models\MessageTemplate;
use App\Models\Role;
use App\Models\SavingsContribution;
use App\Models\SavingsGoal;
use App\Models\SecurityDeposit;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\LedgerService;
use App\Services\LoanCalculator;
use App\Services\NotificationService;
use App\Services\RepaymentService;
use App\Services\SandboxBankingService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DemoDataSeeder extends Seeder
{
    private LoanCalculator $calculator;

    private RepaymentService $repayments;

    private LedgerService $ledger;

    private User $admin;

    public function run(): void
    {
        $this->calculator = app(LoanCalculator::class);
        $this->repayments = app(RepaymentService::class);
        $this->ledger = app(LedgerService::class);
        $this->admin = User::where('email', 'collections@budgets.ng')->firstOrFail();
        $credit = User::where('email', 'credit@budgets.ng')->firstOrFail();

        $this->seedCapital();
        $this->seedCustomers();
        $this->seedDemoApplications($credit);
        $this->seedLoans($credit);
        $this->seedSavings();
        $this->seedSandboxWallet();
        $this->seedSupportContent();

    }

    private function seedCapital(): void
    {
        $this->ledger->post('capital_injection', 'Simulation opening capital', [
            ['code' => '1000', 'debit' => '10000000.00', 'memo' => 'Simulation bank funding'],
            ['code' => '4000', 'credit' => '10000000.00', 'memo' => 'Simulation equity'],
        ], 'demo-opening-capital', null, true, ['environment' => 'simulation']);
    }

    private function seedCustomers(): void
    {
        $branch = Branch::where('code', 'LAG')->firstOrFail();
        $role = Role::where('slug', 'customer')->firstOrFail();

        $people = [
            ['Adaeze', 'Okafor', 'customer@budgets.ng', '+2348040000001', 'verified', 'BSC-000001', 'female', 'Marketing Manager', 'Lagos', 850000, 'employed'],
            ['Chinedu', 'Balogun', 'chinedu@example.ng', '+2348040000002', 'verified', 'BSC-000002', 'male', 'Business Owner', 'Lagos', 620000, 'business_owner'],
            ['Fatima', 'Yusuf', 'fatima@example.ng', '+2348040000003', 'verified', 'BSC-000003', 'female', 'Teacher', 'Abuja', 410000, 'employed'],
            ['Emeka', 'Nwosu', 'emeka@example.ng', '+2348040000004', 'pending', 'BSC-000004', 'male', 'Logistics Coordinator', 'Lagos', 380000, 'employed'],
            ['Zainab', 'Ali', 'zainab@example.ng', '+2348040000005', 'pending', 'BSC-000005', 'female', 'Fashion Entrepreneur', 'Abuja', 520000, 'business_owner'],
            ['Tunde', 'Adeyemi', 'tunde@example.ng', '+2348040000006', 'rejected', 'BSC-000006', 'male', 'Driver', 'Lagos', 220000, 'self_employed'],
        ];

        foreach ($people as [$first, $last, $email, $phone, $kyc, $reference, $gender, $job, $city, $income, $employment]) {
            $user = User::updateOrCreate(['email' => $email], [
                'name' => "{$first} {$last}",
                'phone' => $phone,
                'password' => 'BudgetS!Demo2026',
                'role_id' => $role->id,
                'status' => 'active',
                'email_verified_at' => now(),
            ]);
            // Demo accounts ship with a known transaction PIN so the sandbox
            // wallet can be fully exercised without a setup step.
            $user->forceFill(['transaction_pin_hash' => bcrypt('1234')])->save();

            $customer = Customer::updateOrCreate(['reference' => $reference], [
                'user_id' => $user->id,
                'branch_id' => $branch->id,
                'first_name' => $first,
                'last_name' => $last,
                'date_of_birth' => now()->subYears(29 + (int) substr($reference, -1))->subDays(12)->toDateString(),
                'gender' => $gender,
                'marital_status' => 'single',
                'phone' => $phone,
                'email' => $email,
                'employment_type' => $employment,
                'employer_name' => $employment === 'employed' ? 'Northstar Nigeria Ltd' : null,
                'job_title' => $job,
                'monthly_income' => $income,
                'business_name' => $employment === 'business_owner' ? "{$first} Ventures" : null,
                'business_sector' => $employment === 'business_owner' ? 'Retail and fashion' : null,
                'kyc_status' => $kyc,
                'credit_score' => $kyc === 'verified' ? 690 : null,
                'onboarding_step' => $kyc === 'verified' ? 'verified' : 'kyc_review',
                'phone_verified_at' => $kyc === 'verified' ? now()->subMonths(3) : null,
                'next_of_kin_name' => 'Grace '.$last,
                'next_of_kin_phone' => '+23480500000'.substr($reference, -2),
                'next_of_kin_relationship' => 'Sibling',
                'notes' => 'Simulation demo customer record. Not a real applicant.',
            ]);

            $customer->addresses()->updateOrCreate(['type' => 'residential'], [
                'line1' => $reference === 'BSC-000001' ? '14 Bourdillon Road' : '22 Adeola Odeku Street',
                'city' => $city,
                'state' => $city === 'Abuja' ? 'FCT' : 'Lagos',
                'country' => 'Nigeria',
                'is_primary' => true,
            ]);

            $customer->consents()->updateOrCreate(['type' => 'terms'], [
                'version' => '1.0', 'granted' => true, 'granted_at' => now()->subMonths(3), 'ip_address' => '127.0.0.1',
            ]);

            CustomerKycRecord::updateOrCreate(['customer_id' => $customer->id], [
                'nin_last4' => $kyc === 'verified' ? '4821' : null,
                'bvn_last4' => $kyc === 'verified' ? '9034' : null,
                'nin_status' => $kyc === 'verified' ? 'demo_verified' : 'awaiting_provider',
                'bvn_status' => $kyc === 'verified' ? 'demo_verified' : 'awaiting_provider',
                'liveness_status' => $kyc === 'verified' ? 'demo_verified' : 'pending',
                'address_status' => $kyc === 'verified' ? 'demo_verified' : 'pending',
                'document_status' => $kyc === 'verified' ? 'demo_verified' : 'pending',
                'overall_status' => $kyc === 'verified' ? 'verified' : ($kyc === 'rejected' ? 'rejected' : 'pending'),
                'review_notes' => 'SIMULATION SEED: these statuses are demonstration data, not genuine identity verification.',
                'verified_at' => $kyc === 'verified' ? now()->subMonths(3) : null,
                'metadata' => ['simulation' => true, 'provider_checks' => 'awaiting_authorised_provider'],
            ]);

            if ($reference === 'BSC-000001') {
                Guarantor::updateOrCreate(['customer_id' => $customer->id, 'full_name' => 'Grace Okafor'], [
                    'phone' => '+2348050000011', 'email' => 'grace.okafor@example.ng',
                    'relationship' => 'Sister', 'occupation' => 'Civil Servant', 'employer' => 'Lagos State Government',
                    'address' => 'Surulere, Lagos', 'id_type' => 'NIN', 'id_last4' => '7712',
                    'status' => 'verified', 'consent_at' => now()->subMonths(3),
                ]);
                $customer->businesses()->updateOrCreate(['name' => 'Adaeze Consulting'], [
                    'rc_number' => 'RC-1902233', 'sector' => 'Marketing', 'address' => 'Yaba, Lagos',
                    'monthly_revenue' => 1200000, 'years_operating' => 4, 'employees' => 5,
                ]);
            }
        }
    }

    private function seedDemoApplications(User $credit): void
    {
        $adaeze = Customer::where('reference', 'BSC-000001')->firstOrFail();
        $emeka = Customer::where('reference', 'BSC-000004')->firstOrFail();
        $zainab = Customer::where('reference', 'BSC-000005')->firstOrFail();
        $tunde = Customer::where('reference', 'BSC-000006')->firstOrFail();

        $this->seedApplication($adaeze, 'Personal Growth', 400000, 12, 'under_review', $credit, 'Home renovation and relocation costs.');
        $this->seedApplication($emeka, 'Personal Flex', 150000, 6, 'pending_kyc', $credit, 'School fees for the next academic session.');
        $this->seedApplication($zainab, 'Business Boost', 600000, 9, 'submitted', $credit, 'Purchase of fabric inventory for the December season.');
        $this->seedApplication($tunde, 'Personal Flex', 50000, 3, 'rejected', $credit, 'Emergency transport repairs.', 'Affordability and documentation requirements were not met.');
    }

    private function seedApplication(Customer $customer, string $productName, int $principal, int $months, string $status, User $officer, string $purpose, ?string $rejection = null): void
    {
        $product = LoanProduct::where('name', $productName)->firstOrFail();
        $quote = $this->calculator->quote((string) $principal, $months, $product->pricing(), now()->addMonthNoOverflow()->toDateString());
        $reference = 'BSA-DEMO-'.str_pad((string) (LoanApplication::where('reference', 'like', 'BSA-DEMO-%')->count() + 1), 4, '0', STR_PAD_LEFT);
        if (LoanApplication::where('customer_id', $customer->id)->where('product_name', $productName)->where('principal', $principal)->exists()) {
            return;
        }

        LoanApplication::create([
            'reference' => $reference,
            'customer_id' => $customer->id,
            'loan_product_id' => $product->id,
            'product_name' => $product->name,
            'category' => $product->category,
            'principal' => $quote['principal'],
            'duration_months' => $months,
            'purpose' => $purpose,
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
            'assigned_officer_id' => $officer->id,
            'submitted_at' => now()->subDays(4),
            'decision_at' => $status === 'rejected' ? now()->subDay() : null,
            'rejection_reason' => $rejection,
            'metadata' => ['quote' => $quote, 'environment' => 'simulation'],
        ]);
    }

    private function seedLoans(User $credit): void
    {
        $adaeze = Customer::where('reference', 'BSC-000001')->firstOrFail();
        $chinedu = Customer::where('reference', 'BSC-000002')->firstOrFail();
        $fatima = Customer::where('reference', 'BSC-000003')->firstOrFail();

        $this->createSimulationLoan($adaeze, 'Personal Flex', 300000, 9, CarbonImmutable::today()->subMonthsNoOverflow(2)->day(10), [
            ['amount' => '53833.33', 'paid_at' => today()->subMonths(2)->day(9)],
            ['amount' => '53833.33', 'paid_at' => today()->subMonth()->day(9)],
        ], $credit, 'BSL-2026-900001', 'BSA-2026-900001');

        $this->createSimulationLoan($chinedu, 'Business Boost', 150000, 6, CarbonImmutable::today()->subMonthsNoOverflow(4)->day(2), [], $credit, 'BSL-2026-900002', 'BSA-2026-900002', true);

        $completed = $this->createSimulationLoan($fatima, 'Personal Flex', 100000, 6, CarbonImmutable::today()->subMonthsNoOverflow(9)->day(15), [
            ['amount' => '143500.00', 'paid_at' => today()->subMonths(3)->day(12)],
        ], $credit, 'BSL-2026-900003', 'BSA-2026-900003');

        if ($completed && $completed->securityDeposit && $completed->securityDeposit->status === 'refund_pending') {
            $this->repayments->refundDeposit($completed->securityDeposit, $this->admin, 'SIM-REFUND-900003');
        }
    }

    private function createSimulationLoan(
        Customer $customer,
        string $productName,
        int $principal,
        int $months,
        CarbonImmutable $firstDue,
        array $payments,
        User $credit,
        string $loanReference,
        string $applicationReference,
        bool $overdue = false
    ): ?Loan {
        if (Loan::where('reference', $loanReference)->exists()) {
            return Loan::where('reference', $loanReference)->first();
        }

        $product = LoanProduct::where('name', $productName)->firstOrFail();
        $quote = $this->calculator->quote((string) $principal, $months, $product->pricing(), $firstDue->toDateString());
        $disbursedAt = $firstDue->subMonthNoOverflow()->day(12);

        return DB::transaction(function () use ($customer, $product, $quote, $months, $firstDue, $payments, $credit, $loanReference, $applicationReference, $disbursedAt, $overdue) {
            $application = LoanApplication::create([
                'reference' => $applicationReference,
                'customer_id' => $customer->id,
                'loan_product_id' => $product->id,
                'product_name' => $product->name,
                'category' => $product->category,
                'principal' => $quote['principal'],
                'duration_months' => $months,
                'purpose' => 'Simulation loan for product demonstration.',
                'status' => 'active',
                'is_test' => true,
                'pricing_snapshot' => $quote['pricing_snapshot'],
                'interest_amount' => $quote['interest_amount'],
                'insurance_amount' => $quote['insurance_amount'],
                'annual_charge_amount' => $quote['annual_charge_amount'],
                'total_repayment' => $quote['total_repayment'],
                'security_deposit_amount' => $quote['security_deposit_amount'],
                'monthly_instalment' => $quote['monthly_instalment'],
                'net_disbursement' => $quote['net_disbursement'],
                'assigned_officer_id' => $credit->id,
                'submitted_at' => $disbursedAt->subDays(5),
                'decision_at' => $disbursedAt->subDays(2),
                'agreement_reference' => 'AGR-'.$applicationReference,
                'agreement_accepted_at' => $disbursedAt->subDay(),
                'metadata' => ['quote' => $quote, 'environment' => 'simulation'],
            ]);

            $loan = Loan::create([
                'reference' => $loanReference,
                'loan_application_id' => $application->id,
                'customer_id' => $customer->id,
                'loan_product_id' => $product->id,
                'principal' => $quote['principal'],
                'pricing_snapshot' => $quote['pricing_snapshot'],
                'interest_amount' => $quote['interest_amount'],
                'insurance_amount' => $quote['insurance_amount'],
                'annual_charge_amount' => $quote['annual_charge_amount'],
                'total_repayment' => $quote['total_repayment'],
                'security_deposit_amount' => $quote['security_deposit_amount'],
                'monthly_instalment' => $quote['monthly_instalment'],
                'amount_disbursed' => $quote['principal'],
                'total_paid' => '0.00',
                'outstanding_balance' => $quote['total_repayment'],
                'status' => 'active',
                'is_test' => true,
                'environment' => 'simulation',
                'approved_by' => $credit->id,
                'disbursed_by' => $this->admin->id,
                'disbursement_reference' => 'SIM-DISB-'.$loanReference,
                'disbursed_at' => $disbursedAt,
                'first_due_date' => $firstDue->toDateString(),
                'maturity_date' => $firstDue->addMonthsNoOverflow($months - 1)->toDateString(),
            ]);

            $loan->timestamps = false;
            $loan->forceFill(['created_at' => $disbursedAt, 'updated_at' => now()])->save();
            $loan->timestamps = true;

            foreach ($quote['schedule'] as $row) {
                $loan->schedules()->create($row);
            }

            SecurityDeposit::create([
                'reference' => 'BSD-'.$loanReference,
                'loan_id' => $loan->id,
                'customer_id' => $customer->id,
                'amount_required' => $quote['security_deposit_amount'],
                'amount_collected' => $quote['security_deposit_amount'],
                'status' => 'held',
                'collected_at' => $disbursedAt,
                'notes' => 'Simulation deposit withheld from principal.',
            ]);

            InsuranceRecord::create([
                'loan_id' => $loan->id,
                'customer_id' => $customer->id,
                'provider' => 'simulation_insurer',
                'policy_number' => 'POL-SIM-'.$loanReference,
                'premium_amount' => $quote['insurance_amount'],
                'cover_amount' => $quote['principal'],
                'status' => 'active',
                'starts_at' => $disbursedAt,
                'ends_at' => $firstDue->addMonthsNoOverflow($months - 1),
                'metadata' => ['simulation' => true],
            ]);

            LoanTransaction::create([
                'loan_id' => $loan->id,
                'customer_id' => $customer->id,
                'type' => 'disbursement',
                'amount' => $quote['principal'],
                'reference' => 'LTX-SIM-'.$loanReference,
                'idempotency_key' => 'sim-disbursement-'.$loan->id,
                'status' => 'posted',
                'posted_by' => $this->admin->id,
                'posted_at' => $disbursedAt,
                'metadata' => ['simulation' => true],
            ]);

            $this->ledger->recordDisbursement($loan, true);

            foreach ($payments as $index => $payment) {
                $this->repayments->confirm($loan->fresh(), [
                    'amount' => $payment['amount'],
                    'method' => 'transfer',
                    'provider' => 'simulation',
                    'paid_at' => $payment['paid_at'],
                    'idempotency_key' => 'sim-payment-'.$loanReference.'-'.$index,
                    'notes' => 'Simulation repayment record.',
                ], $this->admin);
            }

            if ($overdue) {
                $this->repayments->recompute($loan->fresh());
            }

            return $loan->fresh();
        });
    }

    private function seedSavings(): void
    {
        $customer = Customer::where('reference', 'BSC-000001')->firstOrFail();
        if ($customer->savingsGoals()->exists()) {
            return;
        }

        $goals = [
            [
                'reference' => 'BSG-DEMO-001', 'name' => 'Land at Ibeju-Lekki', 'category' => 'land',
                'target_amount' => 5000000, 'contribution_amount' => 250000, 'contribution_frequency' => 'monthly',
                'target_date' => today()->addMonths(18), 'property_details' => [
                    'property_type' => 'land', 'location' => 'Ibeju-Lekki, Lagos', 'estimated_cost' => 4500000,
                    'agency_fee' => 150000, 'legal_fee' => 200000, 'survey_fee' => 150000,
                ],
            ],
            [
                'reference' => 'BSG-DEMO-002', 'name' => 'Rent renewal 2027', 'category' => 'rent',
                'target_amount' => 1800000, 'contribution_amount' => 45000, 'contribution_frequency' => 'weekly',
                'target_date' => today()->addMonths(10), 'property_details' => null,
            ],
            [
                'reference' => 'BSG-DEMO-003', 'name' => 'Emergency fund', 'category' => 'emergency',
                'target_amount' => 1000000, 'contribution_amount' => 85000, 'contribution_frequency' => 'monthly',
                'target_date' => today()->addMonths(12), 'property_details' => null,
            ],
        ];

        foreach ($goals as $goalData) {
            $goal = SavingsGoal::create(array_merge($goalData, [
                'customer_id' => $customer->id,
                'status' => 'active',
                'notes' => 'Simulation planning goal. No funds are held.',
            ]));

            if ($goal->reference === 'BSG-DEMO-001') {
                foreach ([3, 2, 1] as $monthsAgo) {
                    SavingsContribution::create([
                        'savings_goal_id' => $goal->id,
                        'customer_id' => $customer->id,
                        'amount' => 250000,
                        'source' => 'plan',
                        'status' => 'planned',
                        'contributed_at' => today()->subMonths($monthsAgo),
                        'note' => 'Planned monthly contribution',
                    ]);
                }
            }
            if ($goal->reference === 'BSG-DEMO-002') {
                foreach ([6, 5, 4] as $weeksAgo) {
                    SavingsContribution::create([
                        'savings_goal_id' => $goal->id,
                        'customer_id' => $customer->id,
                        'amount' => 45000,
                        'source' => 'plan',
                        'status' => 'planned',
                        'contributed_at' => today()->subWeeks($weeksAgo),
                        'note' => 'Planned weekly contribution',
                    ]);
                }
            }
        }
    }

    private function seedSandboxWallet(): void
    {
        $customer = Customer::where('reference', 'BSC-000001')->firstOrFail();
        $banking = app(SandboxBankingService::class);

        $banking->deposit($customer, '850000.00', 'demo-wallet-opening', 'Opening demo wallet balance');

        $goal = $customer->savingsGoals()->where('name', 'Emergency fund')->first();
        if ($goal) {
            $banking->fundGoal($customer, $goal, '120000.00', 'demo-goal-funding', 'Demo savings contribution');
        }
    }

    private function seedSupportContent(): void
    {
        $customer = Customer::where('reference', 'BSC-000001')->firstOrFail();

        Complaint::firstOrCreate(['reference' => 'BSP-DEMO-0001'], [
            'customer_id' => $customer->id,
            'name' => $customer->full_name,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'category' => 'Repayment',
            'subject' => 'Receipt shows a different allocation',
            'description' => 'Simulation complaint: I would like the receipt allocation explained by a support agent.',
            'status' => 'in_review',
            'priority' => 'normal',
        ]);

        ContactMessage::firstOrCreate(['email' => 'prospect@example.ng', 'subject' => 'Business loan enquiry'], [
            'name' => 'Kelechi Obi',
            'phone' => '+2348060000001',
            'message' => 'I would like to understand the documents required for a business loan.',
            'status' => 'new',
        ]);

        app(NotificationService::class)->inApp(
            $customer,
            'Welcome to Budget S',
            'Your simulation workspace is ready. Explore your loan, repayments and Savings & Goals planner.',
            'welcome'
        );
    }
}
