<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * VIP Investment (sandbox simulation).
 *
 * A customer commits a principal for a fixed 12-month term. The platform pays
 * a simple monthly return (2.5% of principal by default) for 12 months and
 * returns the principal at maturity. No real money is accepted: the product is
 * available only while sandbox banking is enabled.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vip_investments', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->string('idempotency_key', 120)->unique();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sandbox_account_id')->constrained('sandbox_accounts')->cascadeOnDelete();
            $table->foreignId('sandbox_transaction_id')->nullable()->constrained('sandbox_transactions')->nullOnDelete();
            $table->decimal('principal', 18, 2);
            $table->decimal('monthly_rate', 8, 6);
            $table->unsignedSmallInteger('tenor_months')->default(12);
            $table->decimal('monthly_payout', 18, 2);
            $table->decimal('total_return', 18, 2);
            $table->decimal('total_paid', 18, 2)->default(0);
            $table->unsignedSmallInteger('payouts_made')->default(0);
            $table->string('status', 20)->default('active');
            $table->timestamp('started_at');
            $table->timestamp('maturity_at');
            $table->timestamp('next_payout_at')->nullable();
            $table->timestamp('principal_returned_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['customer_id', 'status']);
            $table->index(['status', 'next_payout_at']);
        });

        Schema::create('vip_investment_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vip_investment_id')->constrained()->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('kind', 20);
            $table->unsignedSmallInteger('sequence');
            $table->decimal('amount', 18, 2);
            $table->string('status', 20)->default('posted');
            $table->foreignId('sandbox_transaction_id')->nullable()->constrained('sandbox_transactions')->nullOnDelete();
            $table->foreignId('bank_journal_entry_id')->nullable()->constrained('bank_journal_entries')->nullOnDelete();
            $table->timestamp('paid_at');
            $table->timestamps();

            $table->unique(['vip_investment_id', 'kind', 'sequence']);
        });

        DB::table('bank_ledger_accounts')->insertOrIgnore([
            ['code' => '2030', 'name' => 'VIP Investment Liability', 'type' => 'liability', 'normal_balance' => 'credit', 'created_at' => now(), 'updated_at' => now()],
            ['code' => '5200', 'name' => 'VIP Investment Return Expense', 'type' => 'expense', 'normal_balance' => 'debit', 'created_at' => now(), 'updated_at' => now()],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('vip_investment_payouts');
        Schema::dropIfExists('vip_investments');
    }
};
