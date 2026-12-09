<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bill_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('account_id')->constrained('sandbox_accounts')->cascadeOnDelete();
            $table->foreignId('sandbox_transaction_id')->nullable()->constrained('sandbox_transactions')->nullOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('idempotency_key', 120);
            $table->string('provider_code', 60);
            $table->string('provider_name');
            $table->string('category', 30);
            $table->string('identifier', 120);
            $table->string('identifier_label', 60);
            $table->string('meter_type', 20)->nullable();
            $table->string('plan_code', 80)->nullable();
            $table->string('plan_name')->nullable();
            $table->decimal('amount', 18, 2);
            $table->decimal('fee', 18, 2)->default(0);
            $table->string('status', 20)->default('completed');
            $table->string('token', 60)->nullable();
            $table->string('units', 20)->nullable();
            $table->string('customer_name')->nullable();
            $table->string('narration')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();

            $table->unique(['customer_id', 'idempotency_key']);
            $table->index(['customer_id', 'created_at']);
            $table->index(['category', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bill_payments');
    }
};
