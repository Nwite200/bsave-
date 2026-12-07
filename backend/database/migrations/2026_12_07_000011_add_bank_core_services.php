<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Core banking services: a double-entry journal, account limits and a link
 * from each wallet transaction to its journal entry.
 *
 * The journal is the accounting source of truth for sandbox balances. The
 * account balance columns remain a fast projection and must reconcile to the
 * ledger at all times.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bank_ledger_accounts', function (Blueprint $table) {
            $table->string('code', 12)->primary();
            $table->string('name');
            $table->string('type', 20);
            $table->string('normal_balance', 6);
            $table->timestamps();
        });

        Schema::create('bank_journal_entries', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->string('idempotency_key', 160)->unique();
            $table->string('type', 40);
            $table->string('description');
            $table->decimal('amount', 18, 2);
            $table->string('status', 20)->default('posted');
            $table->timestamp('posted_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['type', 'posted_at']);
        });

        Schema::create('bank_journal_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('journal_entry_id')->constrained('bank_journal_entries')->cascadeOnDelete();
            $table->string('account_code', 12);
            $table->decimal('debit', 18, 2)->default(0);
            $table->decimal('credit', 18, 2)->default(0);
            $table->string('memo')->nullable();
            $table->timestamps();

            $table->foreign('account_code')->references('code')->on('bank_ledger_accounts');
            $table->index(['account_code', 'id']);
        });

        Schema::table('sandbox_accounts', function (Blueprint $table) {
            $table->string('tier', 20)->default('sandbox');
            $table->decimal('per_transaction_limit', 18, 2)->default(1000000);
            $table->decimal('daily_out_limit', 18, 2)->default(2000000);
            $table->decimal('monthly_out_limit', 18, 2)->default(5000000);
        });

        Schema::table('sandbox_transactions', function (Blueprint $table) {
            $table->foreignId('bank_journal_entry_id')->nullable()->after('account_id')
                ->constrained('bank_journal_entries')->nullOnDelete();
        });

        $now = now();
        DB::table('bank_ledger_accounts')->insert([
            ['code' => '1000', 'name' => 'Cash and Sandbox Settlement', 'type' => 'asset', 'normal_balance' => 'debit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '1100', 'name' => 'Loans Receivable', 'type' => 'asset', 'normal_balance' => 'debit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '2000', 'name' => 'Customer Wallet Liability', 'type' => 'liability', 'normal_balance' => 'credit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '2010', 'name' => 'Customer Savings Liability', 'type' => 'liability', 'normal_balance' => 'credit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '3000', 'name' => 'Fee and Charge Income', 'type' => 'income', 'normal_balance' => 'credit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '4000', 'name' => 'Opening Equity', 'type' => 'equity', 'normal_balance' => 'credit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '5000', 'name' => 'Suspense and Unallocated', 'type' => 'asset', 'normal_balance' => 'debit', 'created_at' => $now, 'updated_at' => $now],
            ['code' => '9000', 'name' => 'Partner Settlement Due', 'type' => 'asset', 'normal_balance' => 'debit', 'created_at' => $now, 'updated_at' => $now],
        ]);
    }

    public function down(): void
    {
        Schema::table('sandbox_transactions', function (Blueprint $table) {
            $table->dropConstrainedForeignId('bank_journal_entry_id');
        });
        Schema::table('sandbox_accounts', function (Blueprint $table) {
            $table->dropColumn(['tier', 'per_transaction_limit', 'daily_out_limit', 'monthly_out_limit']);
        });
        Schema::dropIfExists('bank_journal_lines');
        Schema::dropIfExists('bank_journal_entries');
        Schema::dropIfExists('bank_ledger_accounts');
    }
};
