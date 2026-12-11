<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payout_requests', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->string('idempotency_key', 120)->unique();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('sandbox_account_id')->constrained('sandbox_accounts')->cascadeOnDelete();
            $table->string('type', 20)->default('withdrawal');
            $table->string('bank_code', 10);
            $table->string('bank_name');
            $table->string('account_number', 24);
            $table->string('account_name');
            $table->decimal('amount', 18, 2);
            $table->decimal('fee', 18, 2)->default(0);
            $table->string('narration')->nullable();
            $table->string('status', 20)->default('pending');
            $table->string('provider', 30)->default('wema');
            $table->string('provider_reference', 120)->nullable();
            $table->string('provider_status', 60)->nullable();
            $table->text('provider_message')->nullable();
            $table->json('request_payload')->nullable();
            $table->json('response_payload')->nullable();
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->timestamp('reserved_at')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('reversed_at')->nullable();
            $table->foreignId('wallet_transaction_id')->nullable()->constrained('sandbox_transactions')->nullOnDelete();
            $table->foreignId('journal_entry_id')->nullable()->constrained('bank_journal_entries')->nullOnDelete();
            $table->foreignId('reversal_transaction_id')->nullable()->constrained('sandbox_transactions')->nullOnDelete();
            $table->foreignId('reversal_journal_entry_id')->nullable()->constrained('bank_journal_entries')->nullOnDelete();
            $table->timestamps();

            $table->index(['customer_id', 'created_at']);
            $table->index(['status', 'created_at']);
            $table->index(['provider_reference']);
        });

        Schema::create('payout_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payout_request_id')->constrained()->cascadeOnDelete();
            $table->string('event', 60);
            $table->string('from_status', 20)->nullable();
            $table->string('to_status', 20)->nullable();
            $table->text('message')->nullable();
            $table->json('payload')->nullable();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['payout_request_id', 'created_at']);
        });

        DB::table('bank_ledger_accounts')->insertOrIgnore([
            ['code' => '2050', 'name' => 'Payout Clearing', 'type' => 'liability', 'normal_balance' => 'credit', 'created_at' => now(), 'updated_at' => now()],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('payout_events');
        Schema::dropIfExists('payout_requests');
    }
};
