<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('virtual_cards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('account_id')->constrained('sandbox_accounts')->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('name_on_card');
            $table->string('brand', 20)->default('visa');
            $table->string('design', 20)->default('emerald');
            $table->text('pan');
            $table->string('last4', 4);
            $table->string('expiry_month', 2);
            $table->string('expiry_year', 4);
            $table->text('cvv');
            $table->string('status', 20)->default('active');
            $table->decimal('spend_limit', 18, 2)->default(200000);
            $table->string('currency', 3)->default('NGN');
            $table->json('metadata')->nullable();
            $table->timestamp('frozen_at')->nullable();
            $table->timestamp('terminated_at')->nullable();
            $table->timestamps();

            $table->index(['customer_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('virtual_cards');
    }
};
