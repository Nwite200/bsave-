<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sandbox banking ledger.
 *
 * These tables exist so the full customer journey can be exercised without a
 * bank partner. They are NOT a bank ledger, they do not hold real money and
 * they must remain disabled in production. See config/banking.php.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sandbox_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('account_number', 24)->unique();
            $table->string('account_name');
            $table->string('currency', 3)->default('NGN');
            $table->decimal('ledger_balance', 18, 2)->default(0);
            $table->decimal('available_balance', 18, 2)->default(0);
            $table->string('status', 20)->default('active');
            $table->boolean('is_sandbox')->default(true);
            $table->timestamps();
        });

        Schema::create('sandbox_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained('sandbox_accounts')->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('idempotency_key', 120)->unique();
            $table->string('type', 30);
            $table->string('direction', 10);
            $table->decimal('amount', 18, 2);
            $table->decimal('fee', 18, 2)->default(0);
            $table->decimal('balance_after', 18, 2);
            $table->string('status', 20)->default('completed');
            $table->foreignId('counterparty_account_id')->nullable()->constrained('sandbox_accounts')->nullOnDelete();
            $table->string('counterparty_name')->nullable();
            $table->string('counterparty_account_number', 24)->nullable();
            $table->string('narration')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['account_id', 'created_at']);
            $table->index(['type', 'status']);
        });

        Schema::create('sandbox_beneficiaries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('account_number', 24);
            $table->string('bank_name')->default('Budget S Sandbox');
            $table->string('status', 20)->default('active');
            $table->timestamps();

            $table->unique(['customer_id', 'account_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sandbox_beneficiaries');
        Schema::dropIfExists('sandbox_transactions');
        Schema::dropIfExists('sandbox_accounts');
    }
};
