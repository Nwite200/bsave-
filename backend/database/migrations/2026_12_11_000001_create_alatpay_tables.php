<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('alatpay_wallets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('business_id', 80)->nullable();
            $table->string('static_wallet_id', 80)->nullable()->unique();
            $table->string('otp_tracking_id', 80)->nullable();
            $table->string('account_number', 24)->nullable()->unique();
            $table->string('account_name')->nullable();
            $table->string('bank_name', 60)->default('Wema Bank');
            $table->string('bank_code', 10)->default('035');
            $table->unsignedTinyInteger('wallet_type')->default(1);
            $table->string('status', 30)->default('otp_pending');
            $table->timestamp('last_synced_at')->nullable();
            $table->text('last_error')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['status', 'last_synced_at']);
        });

        Schema::create('alatpay_collections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('alatpay_wallet_id')->constrained('alatpay_wallets')->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('provider_transaction_id', 120)->unique();
            $table->decimal('amount', 18, 2);
            $table->string('narration')->nullable();
            $table->string('channel', 40)->nullable();
            $table->string('status', 30)->default('pending');
            $table->timestamp('paid_at')->nullable();
            $table->json('raw')->nullable();
            $table->foreignId('sandbox_transaction_id')->nullable()->constrained('sandbox_transactions')->nullOnDelete();
            $table->foreignId('bank_journal_entry_id')->nullable()->constrained('bank_journal_entries')->nullOnDelete();
            $table->timestamp('credited_at')->nullable();
            $table->timestamps();

            $table->index(['customer_id', 'paid_at']);
        });

        Schema::create('alatpay_webhook_events', function (Blueprint $table) {
            $table->id();
            $table->string('event_type', 80)->nullable();
            $table->boolean('signature_valid')->default(false);
            $table->string('ip', 60)->nullable();
            $table->json('payload')->nullable();
            $table->json('headers')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->text('error')->nullable();
            $table->timestamps();
        });

        DB::table('bank_ledger_accounts')->insertOrIgnore([
            ['code' => '5100', 'name' => 'Provider and Collection Fees', 'type' => 'expense', 'normal_balance' => 'debit', 'created_at' => now(), 'updated_at' => now()],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('alatpay_webhook_events');
        Schema::dropIfExists('alatpay_collections');
        Schema::dropIfExists('alatpay_wallets');
    }
};
