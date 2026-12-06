<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\LedgerAccount;
use App\Models\LoanProduct;
use App\Models\MessageTemplate;
use App\Models\ProviderIntegration;
use App\Models\Role;
use App\Models\User;
use App\Services\LedgerService;
use Illuminate\Database\Seeder;

class CatalogSeeder extends Seeder
{
    public function run(): void
    {
        $lagos = Branch::updateOrCreate(['code' => 'LAG'], ['name' => 'Lagos Mainland', 'address' => 'Yaba, Lagos', 'phone' => '+234 800 000 0000', 'is_active' => true]);
        Branch::updateOrCreate(['code' => 'ABJ'], ['name' => 'Abuja Central', 'address' => 'Wuse, Abuja', 'phone' => '+234 800 000 0001', 'is_active' => true]);

        $staff = [
            ['name' => 'Amara Eze', 'email' => 'admin@budgets.ng', 'phone' => '+2348030000001', 'role' => 'super_admin', 'code' => 'BS-ADM-001', 'password' => 'BudgetS!Admin2026'],
            ['name' => 'Segun Adebayo', 'email' => 'credit@budgets.ng', 'phone' => '+2348030000002', 'role' => 'credit_officer', 'code' => 'BS-CR-001', 'password' => 'BudgetS!Credit2026'],
            ['name' => 'Ngozi Obi', 'email' => 'collections@budgets.ng', 'phone' => '+2348030000003', 'role' => 'collections_officer', 'code' => 'BS-COL-001', 'password' => 'BudgetS!Collect2026'],
            ['name' => 'Ibrahim Sule', 'email' => 'compliance@budgets.ng', 'phone' => '+2348030000004', 'role' => 'compliance_officer', 'code' => 'BS-CMP-001', 'password' => 'BudgetS!Comply2026'],
            ['name' => 'Tolu Ajayi', 'email' => 'support@budgets.ng', 'phone' => '+2348030000005', 'role' => 'support_agent', 'code' => 'BS-SUP-001', 'password' => 'BudgetS!Support2026'],
        ];

        foreach ($staff as $person) {
            User::updateOrCreate(['email' => $person['email']], [
                'name' => $person['name'],
                'phone' => $person['phone'],
                'password' => $person['password'],
                'role_id' => Role::where('slug', $person['role'])->value('id'),
                'branch_id' => $lagos->id,
                'staff_code' => $person['code'],
                'status' => 'active',
                'two_factor_enabled' => false,
                'email_verified_at' => now(),
            ]);
        }

        $products = [
            [
                'name' => 'Personal Flex', 'slug' => 'personal-flex', 'category' => 'personal',
                'description' => 'Flexible personal financing for school fees, medical needs, rent and family obligations.',
                'min_amount' => 20000, 'max_amount' => 500000, 'min_duration_months' => 3, 'max_duration_months' => 12,
            ],
            [
                'name' => 'Personal Growth', 'slug' => 'personal-growth', 'category' => 'personal',
                'description' => 'Larger personal facility for home improvements, relocation and major life goals.',
                'min_amount' => 100000, 'max_amount' => 2000000, 'min_duration_months' => 6, 'max_duration_months' => 24,
            ],
            [
                'name' => 'Business Boost', 'slug' => 'business-boost', 'category' => 'business',
                'description' => 'Working capital for inventory, equipment and business expansion. Guarantor required.',
                'min_amount' => 250000, 'max_amount' => 5000000, 'min_duration_months' => 6, 'max_duration_months' => 18,
                'requires_guarantor' => true,
            ],
            [
                'name' => 'Salary Bridge', 'slug' => 'salary-bridge', 'category' => 'personal',
                'description' => 'Short-term salary bridge for verified employees with predictable income.',
                'min_amount' => 10000, 'max_amount' => 200000, 'min_duration_months' => 1, 'max_duration_months' => 6,
            ],
        ];

        foreach ($products as $product) {
            LoanProduct::updateOrCreate(['slug' => $product['slug']], array_merge([
                'monthly_interest_rate' => 0.06,
                'insurance_rate' => 0.05,
                'annual_charge_rate' => 0.05,
                'security_deposit_rate' => 0.10,
                'repayment_frequency' => 'monthly',
                'requires_guarantor' => false,
                'is_active' => true,
                'effective_from' => today(),
                'metadata' => ['pricing_review_status' => 'pending_legal_review'],
            ], $product));
        }

        foreach (LedgerService::ACCOUNTS as $code => [$name, $type, $normal]) {
            LedgerAccount::updateOrCreate(['code' => $code], [
                'name' => $name, 'type' => $type, 'normal_balance' => $normal, 'is_system' => true,
            ]);
        }

        $templates = [
            ['key' => 'application_received', 'channel' => 'in_app', 'name' => 'Application received', 'subject' => 'Application received', 'body' => 'Hello {{name}}, we received your loan application {{reference}}. We will contact you if we need anything else.'],
            ['key' => 'application_approved', 'channel' => 'in_app', 'name' => 'Application approved', 'subject' => 'Your application was approved', 'body' => 'Hello {{name}}, your application {{reference}} has been approved and is awaiting your acceptance.'],
            ['key' => 'agreement_accepted', 'channel' => 'in_app', 'name' => 'Agreement accepted', 'subject' => 'Agreement accepted', 'body' => 'Your agreement for {{reference}} has been recorded. The loan will only be disbursed through an authorised provider.'],
            ['key' => 'payment_received', 'channel' => 'in_app', 'name' => 'Payment received', 'subject' => 'Payment received', 'body' => 'We recorded ₦{{amount}} against loan {{reference}}. Receipt: {{receipt}}.'],
            ['key' => 'email_verification_code', 'channel' => 'email', 'name' => 'Email verification code', 'subject' => 'Your Budget S verification code', 'body' => 'Hello {{name}}, your verification code is {{code}}. It expires in 15 minutes. Do not share it.'],
            ['key' => 'password_reset_code', 'channel' => 'email', 'name' => 'Password reset code', 'subject' => 'Reset your Budget S password', 'body' => 'Hello {{name}}, your password reset code is {{code}}. It expires in 15 minutes.'],
            ['key' => 'reminder_before_due', 'channel' => 'email', 'name' => 'Upcoming repayment reminder', 'subject' => 'Upcoming repayment for {{loan_reference}}', 'body' => 'Hello {{name}}, your instalment of ₦{{amount}} for loan {{loan_reference}} is due on {{due_date}}. If you have already paid, please disregard this message.'],
            ['key' => 'reminder_due_today', 'channel' => 'email', 'name' => 'Repayment due today', 'subject' => 'Repayment due today', 'body' => 'Hello {{name}}, your instalment of ₦{{amount}} for loan {{loan_reference}} is due today, {{due_date}}. Please use the repayment details in your portal.'],
            ['key' => 'reminder_overdue_1', 'channel' => 'email', 'name' => 'First overdue reminder', 'subject' => 'Repayment follow-up', 'body' => 'Hello {{name}}, our records show that ₦{{amount}} for loan {{loan_reference}} was due on {{due_date}} and remains outstanding. If you have already paid, please disregard this message.'],
            ['key' => 'reminder_overdue', 'channel' => 'email', 'name' => 'Overdue reminder', 'subject' => 'Repayment follow-up', 'body' => 'Hello {{name}}, your instalment of ₦{{amount}} for loan {{loan_reference}} is {{days}} day(s) overdue. Please contact support if you need help arranging payment.'],
            ['key' => 'reminder_overdue_30', 'channel' => 'email', 'name' => 'Thirty day follow-up', 'subject' => 'Support with your repayment', 'body' => 'Hello {{name}}, loan {{loan_reference}} has an outstanding instalment of ₦{{amount}} overdue since {{due_date}}. We would like to help you resolve it. Please contact our support team.'],
            ['key' => 'staff_custom_message', 'channel' => 'in_app', 'name' => 'Staff message', 'subject' => '{{subject}}', 'body' => '{{message}}'],
        ];

        foreach ($templates as $template) {
            MessageTemplate::updateOrCreate(['key' => $template['key']], array_merge($template, ['is_active' => true]));
        }

        $providers = [
            ['name' => 'Identity Provider Adapter (sandbox)', 'type' => 'kyc', 'driver' => 'sandbox_kyc', 'supported_checks' => ['nin', 'bvn', 'liveness', 'address']],
            ['name' => 'Payment Provider Adapter (sandbox)', 'type' => 'payment', 'driver' => 'sandbox_payments', 'supported_checks' => ['collections', 'payouts']],
            ['name' => 'SMS Adapter (log only)', 'type' => 'sms', 'driver' => 'log_sms', 'supported_checks' => ['transactional']],
            ['name' => 'WhatsApp Adapter (log only)', 'type' => 'whatsapp', 'driver' => 'log_whatsapp', 'supported_checks' => ['transactional']],
            ['name' => 'SMTP Email', 'type' => 'email', 'driver' => 'smtp', 'supported_checks' => ['transactional']],
            ['name' => 'Self-hosted Ollama', 'type' => 'ai', 'driver' => 'ollama', 'supported_checks' => ['chat']],
        ];

        foreach ($providers as $provider) {
            ProviderIntegration::updateOrCreate(['type' => $provider['type'], 'driver' => $provider['driver']], array_merge($provider, [
                'is_enabled' => false,
                'environment' => 'sandbox',
                'config' => ['note' => 'Disabled until credentials and authorisations are provided.'],
            ]));
        }
    }
}
