<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ajo_groups', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->foreignId('creator_id')->constrained('customers')->cascadeOnDelete();
            $table->string('name');
            $table->decimal('contribution_amount', 18, 2);
            $table->string('frequency', 20)->default('monthly');
            $table->unsignedTinyInteger('member_limit');
            $table->date('start_date');
            $table->string('status', 30)->default('pending_approval');
            $table->json('payout_order')->nullable();
            $table->json('schedule')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->string('rejection_reason')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });

        Schema::create('ajo_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('group_id')->constrained('ajo_groups')->cascadeOnDelete();
            $table->string('name');
            $table->string('phone', 30);
            $table->string('email')->nullable();
            $table->unsignedTinyInteger('position');
            $table->boolean('is_creator')->default(false);
            $table->string('status', 20)->default('active');
            $table->timestamps();
            $table->index(['group_id', 'position']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ajo_members');
        Schema::dropIfExists('ajo_groups');
    }
};
