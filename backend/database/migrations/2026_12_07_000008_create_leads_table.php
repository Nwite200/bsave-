<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->string('reference')->unique();
            $table->string('name');
            $table->string('phone', 30);
            $table->string('email');
            $table->string('interest_type', 40)->default('other');
            $table->text('message')->nullable();
            $table->string('preferred_contact', 20)->default('phone');
            $table->boolean('consent')->default(false);
            $table->string('source_page')->nullable();
            $table->foreignId('ai_conversation_id')->nullable()->constrained()->nullOnDelete();
            $table->text('summary')->nullable();
            $table->string('status', 30)->default('new');
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('leads');
    }
};
