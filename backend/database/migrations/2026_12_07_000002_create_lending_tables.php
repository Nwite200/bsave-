<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('loan_products', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->string('category', 20);
            $table->text('description')->nullable();
            $table->decimal('min_amount', 15, 2);
            $table->decimal('max_amount', 15, 2);
            $table->unsignedSmallInteger('min_duration_months')->default(1);
            $table->unsignedSmallInteger('max_duration_months')->default(12);
            $table->decimal('monthly_interest_rate', 6, 4)->default(0.0600);
            $table->decimal('insurance_rate', 6, 4)->default(0.0500);
            $table->decimal('annual_charge_rate', 6, 4)->default(0.0500);
            $table->decimal('security_deposit_rate', 6, 4)->default(0.1000);
            $table->string('repayment_frequency', 20)->default('monthly');
            $table->boolean('requires_guarantor')->default(false);
            $table->boolean('is_active')->default(true);
            $table->date('effective_from')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['is_active', 'category']);
        });

        Schema::create('loan_applications', function (Blueprint $table) {
            $table->id();
            $table->string('reference')->unique();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('loan_product_id')->nullable()->constrained()->nullOnDelete();
            $table->string('product_name');
            $table->string('category', 20);
            $table->decimal('principal', 15, 2);
            $table->unsignedSmallInteger('duration_months');
            $table->text('purpose')->nullable();
            $table->string('status', 40)->default('draft');
            $table->json('pricing_snapshot');
            $table->decimal('interest_amount', 15, 2);
            $table->decimal('insurance_amount', 15, 2);
            $table->decimal('annual_charge_amount', 15, 2);
            $table->decimal('total_repayment', 15, 2);
            $table->decimal('security_deposit_amount', 15, 2);
            $table->decimal('monthly_instalment', 15, 2);
            $table->decimal('net_disbursement', 15, 2);
            $table->date('requested_first_due_date')->nullable();
            $table->foreignId('guarantor_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('business_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('assigned_officer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('decision_at')->nullable();
            $table->text('decision_notes')->nullable();
            $table->text('rejection_reason')->nullable();
            $table->string('agreement_reference')->nullable();
            $table->timestamp('agreement_accepted_at')->nullable();
            $table->timestamp('information_requested_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
            $table->index(['customer_id', 'status']);
        });

        Schema::create('loan_approvals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_application_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('level')->default(1);
            $table->foreignId('approver_id')->constrained('users')->restrictOnDelete();
            $table->string('decision', 30);
            $table->text('notes')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
            $table->unique(['loan_application_id', 'level']);
        });

        Schema::create('loans', function (Blueprint $table) {
            $table->id();
            $table->string('reference')->unique();
            $table->foreignId('loan_application_id')->unique()->constrained()->restrictOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->foreignId('loan_product_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('principal', 15, 2);
            $table->json('pricing_snapshot');
            $table->decimal('interest_amount', 15, 2);
            $table->decimal('insurance_amount', 15, 2);
            $table->decimal('annual_charge_amount', 15, 2);
            $table->decimal('total_repayment', 15, 2);
            $table->decimal('security_deposit_amount', 15, 2);
            $table->decimal('monthly_instalment', 15, 2);
            $table->decimal('amount_disbursed', 15, 2)->default(0);
            $table->decimal('total_paid', 15, 2)->default(0);
            $table->decimal('outstanding_balance', 15, 2);
            $table->string('status', 30)->default('awaiting_disbursement');
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('disbursed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('disbursement_reference')->nullable();
            $table->timestamp('disbursed_at')->nullable();
            $table->date('first_due_date')->nullable();
            $table->date('maturity_date')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->timestamp('written_off_at')->nullable();
            $table->timestamps();
            $table->index(['status', 'maturity_date']);
            $table->index(['customer_id', 'status']);
        });

        Schema::create('loan_schedules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('installment_no');
            $table->date('due_date');
            $table->decimal('principal_due', 15, 2)->default(0);
            $table->decimal('interest_due', 15, 2)->default(0);
            $table->decimal('insurance_due', 15, 2)->default(0);
            $table->decimal('annual_charge_due', 15, 2)->default(0);
            $table->decimal('total_due', 15, 2);
            $table->decimal('amount_paid', 15, 2)->default(0);
            $table->string('status', 20)->default('pending');
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->unique(['loan_id', 'installment_no']);
            $table->index(['due_date', 'status']);
        });

        Schema::create('payment_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_id')->constrained()->restrictOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->string('reference')->unique();
            $table->string('idempotency_key')->unique();
            $table->decimal('amount', 15, 2);
            $table->string('method', 30)->default('transfer');
            $table->string('status', 20)->default('pending');
            $table->string('provider')->nullable();
            $table->string('provider_reference')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->foreignId('confirmed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('confirmed_at')->nullable();
            $table->string('receipt_number')->nullable()->unique();
            $table->text('notes')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
            $table->index(['loan_id', 'status']);
        });

        Schema::create('repayment_allocations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_record_id')->constrained()->cascadeOnDelete();
            $table->foreignId('loan_schedule_id')->nullable()->constrained()->nullOnDelete();
            $table->string('component', 30);
            $table->decimal('amount', 15, 2);
            $table->timestamps();
            $table->index(['payment_record_id', 'component']);
        });

        Schema::create('loan_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_id')->constrained()->restrictOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->string('type', 40);
            $table->decimal('amount', 15, 2);
            $table->string('reference')->unique();
            $table->string('idempotency_key')->unique();
            $table->string('provider')->nullable();
            $table->string('provider_reference')->nullable();
            $table->string('status', 20)->default('posted');
            $table->foreignId('posted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('posted_at')->nullable();
            $table->foreignId('reversed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('reversal_of_id')->nullable()->constrained('loan_transactions')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['loan_id', 'type']);
        });

        Schema::create('security_deposits', function (Blueprint $table) {
            $table->id();
            $table->string('reference')->unique();
            $table->foreignId('loan_id')->constrained()->restrictOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->decimal('amount_required', 15, 2);
            $table->decimal('amount_collected', 15, 2)->default(0);
            $table->string('status', 30)->default('pending');
            $table->timestamp('collected_at')->nullable();
            $table->timestamp('refunded_at')->nullable();
            $table->string('refund_reference')->nullable();
            $table->unsignedBigInteger('ledger_transaction_id')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });

        Schema::create('insurance_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_id')->constrained()->restrictOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->string('provider')->nullable();
            $table->string('policy_number')->nullable();
            $table->decimal('premium_amount', 15, 2);
            $table->decimal('cover_amount', 15, 2)->default(0);
            $table->string('status', 20)->default('active');
            $table->date('starts_at')->nullable();
            $table->date('ends_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['status', 'ends_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('insurance_records');
        Schema::dropIfExists('security_deposits');
        Schema::dropIfExists('loan_transactions');
        Schema::dropIfExists('repayment_allocations');
        Schema::dropIfExists('payment_records');
        Schema::dropIfExists('loan_schedules');
        Schema::dropIfExists('loans');
        Schema::dropIfExists('loan_approvals');
        Schema::dropIfExists('loan_applications');
        Schema::dropIfExists('loan_products');
    }
};
