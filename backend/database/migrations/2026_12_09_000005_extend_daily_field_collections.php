<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_savings_accounts', function (Blueprint $table) {
            $table->date('start_date')->nullable();
            $table->unsignedSmallInteger('cycle_days')->default(30);
            $table->decimal('monthly_deduction', 18, 2)->default(1000);
            $table->date('next_settlement_date')->nullable();
            $table->foreignId('officer_id')->nullable()->constrained('users')->nullOnDelete();
        });

        Schema::create('daily_officer_customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('officer_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('assigned_by')->nullable()->constrained('users')->nullOnDelete();
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->unique(['officer_id', 'customer_id']);
        });

        Schema::table('daily_savings_transactions', function (Blueprint $table) {
            $table->date('collection_date')->nullable();
            $table->string('receipt_number', 40)->nullable();
            $table->foreignId('remittance_id')->nullable();
            $table->unique(['account_id', 'collection_date']);
        });

        Schema::create('daily_remittances', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->foreignId('officer_id')->constrained('users')->cascadeOnDelete();
            $table->date('business_date');
            $table->decimal('declared_amount', 18, 2);
            $table->decimal('verified_amount', 18, 2)->nullable();
            $table->decimal('difference', 18, 2)->default(0);
            $table->string('status', 24)->default('submitted');
            $table->foreignId('cashier_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('notes')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
            $table->index(['officer_id', 'business_date']);
        });

        Schema::table('daily_savings_transactions', function (Blueprint $table) {
            $table->foreign('remittance_id')->references('id')->on('daily_remittances')->nullOnDelete();
        });

        DB::statement('UPDATE daily_savings_transactions SET collection_date = DATE(created_at) WHERE collection_date IS NULL');

        DB::table('bank_ledger_accounts')->insertOrIgnore([
            ['code' => '9010', 'name' => 'Field Cash in Transit', 'type' => 'asset', 'normal_balance' => 'debit', 'created_at' => now(), 'updated_at' => now()],
            ['code' => '2020', 'name' => 'Daily Contribution Liability', 'type' => 'liability', 'normal_balance' => 'credit', 'created_at' => now(), 'updated_at' => now()],
            ['code' => '3010', 'name' => 'Programme Deduction Payable', 'type' => 'liability', 'normal_balance' => 'credit', 'created_at' => now(), 'updated_at' => now()],
        ]);
    }

    public function down(): void
    {
        Schema::table('daily_savings_transactions', function (Blueprint $table) {
            $table->dropForeign(['remittance_id']);
            $table->dropUnique(['account_id', 'collection_date']);
            $table->dropColumn(['collection_date', 'receipt_number', 'remittance_id']);
        });
        Schema::dropIfExists('daily_remittances');
        Schema::dropIfExists('daily_officer_customers');
        Schema::table('daily_savings_accounts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('officer_id');
            $table->dropColumn(['start_date', 'cycle_days', 'monthly_deduction', 'next_settlement_date']);
        });
    }
};
