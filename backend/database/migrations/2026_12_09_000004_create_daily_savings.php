<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('daily_savings_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('account_number', 24)->unique();
            $table->decimal('balance', 18, 2)->default(0);
            $table->decimal('daily_target', 18, 2)->default(1000);
            $table->string('status', 20)->default('active');
            $table->timestamps();
        });

        Schema::create('daily_savings_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('account_id')->constrained('daily_savings_accounts')->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('agent_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('idempotency_key', 120)->unique();
            $table->decimal('amount', 18, 2);
            $table->string('type', 20)->default('credit');
            $table->decimal('balance_after', 18, 2);
            $table->string('narration')->nullable();
            $table->string('status', 20)->default('completed');
            $table->timestamps();
            $table->index(['account_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('daily_savings_transactions');
        Schema::dropIfExists('daily_savings_accounts');
    }
};
