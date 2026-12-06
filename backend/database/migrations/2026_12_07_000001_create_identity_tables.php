<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branches', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('code')->unique();
            $table->string('address')->nullable();
            $table->string('phone')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('roles', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->string('description')->nullable();
            $table->boolean('is_system')->default(false);
            $table->timestamps();
        });

        Schema::create('permissions', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->string('group_name')->default('general');
            $table->timestamps();
        });

        Schema::create('permission_role', function (Blueprint $table) {
            $table->foreignId('role_id')->constrained()->cascadeOnDelete();
            $table->foreignId('permission_id')->constrained()->cascadeOnDelete();
            $table->primary(['role_id', 'permission_id']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('role_id')->nullable()->after('id')->constrained()->nullOnDelete();
            $table->foreignId('branch_id')->nullable()->after('role_id')->constrained()->nullOnDelete();
            $table->string('phone', 30)->nullable()->unique()->after('email');
            $table->string('staff_code', 40)->nullable()->unique();
            $table->string('status', 20)->default('active');
            $table->boolean('two_factor_enabled')->default(false);
            $table->timestamp('last_login_at')->nullable();
        });

        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('first_name');
            $table->string('middle_name')->nullable();
            $table->string('last_name');
            $table->date('date_of_birth')->nullable();
            $table->string('gender', 20)->nullable();
            $table->string('marital_status', 30)->nullable();
            $table->string('phone', 30);
            $table->string('email');
            $table->string('employment_type', 30)->default('employed');
            $table->string('employer_name')->nullable();
            $table->string('job_title')->nullable();
            $table->date('employment_started_on')->nullable();
            $table->decimal('monthly_income', 15, 2)->default(0);
            $table->decimal('other_monthly_income', 15, 2)->default(0);
            $table->string('business_name')->nullable();
            $table->string('business_registration_number')->nullable();
            $table->string('business_sector')->nullable();
            $table->string('business_address')->nullable();
            $table->string('kyc_status', 30)->default('not_started');
            $table->unsignedSmallInteger('credit_score')->nullable();
            $table->string('onboarding_step', 40)->default('profile');
            $table->string('next_of_kin_name')->nullable();
            $table->string('next_of_kin_phone', 30)->nullable();
            $table->string('next_of_kin_relationship', 40)->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_blacklisted')->default(false);
            $table->timestamps();
            $table->softDeletes();
            $table->index(['kyc_status', 'created_at']);
            $table->index('phone');
            $table->index('email');
        });

        Schema::create('customer_addresses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('type', 20)->default('residential');
            $table->string('line1');
            $table->string('line2')->nullable();
            $table->string('city');
            $table->string('state');
            $table->string('country')->default('Nigeria');
            $table->string('postal_code', 20)->nullable();
            $table->boolean('is_primary')->default(false);
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
            $table->index(['customer_id', 'type']);
        });

        Schema::create('customer_consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('type', 60);
            $table->string('version', 20)->default('1.0');
            $table->boolean('granted')->default(true);
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 500)->nullable();
            $table->timestamp('granted_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('provider_integrations', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('type', 30);
            $table->string('driver', 60);
            $table->boolean('is_enabled')->default(false);
            $table->string('environment', 20)->default('sandbox');
            $table->text('credentials')->nullable();
            $table->json('config')->nullable();
            $table->json('supported_checks')->nullable();
            $table->timestamps();
            $table->unique(['type', 'driver']);
        });

        Schema::create('customer_documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('type', 50);
            $table->string('title')->nullable();
            $table->string('path');
            $table->string('original_name');
            $table->string('mime_type', 100)->nullable();
            $table->unsignedBigInteger('size')->default(0);
            $table->string('status', 20)->default('pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('review_notes')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->date('expires_at')->nullable();
            $table->timestamps();
            $table->index(['customer_id', 'type', 'status']);
        });

        Schema::create('customer_kyc_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('nin_last4', 4)->nullable();
            $table->string('bvn_last4', 4)->nullable();
            $table->string('nin_status', 30)->default('not_started');
            $table->string('bvn_status', 30)->default('not_started');
            $table->string('liveness_status', 30)->default('not_started');
            $table->string('address_status', 30)->default('not_started');
            $table->string('document_status', 30)->default('not_started');
            $table->string('overall_status', 30)->default('not_started');
            $table->string('provider_reference')->nullable();
            $table->json('metadata')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('review_notes')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
        });

        Schema::create('verification_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('provider_integration_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('consent_id')->nullable()->constrained('customer_consents')->nullOnDelete();
            $table->string('type', 30);
            $table->string('status', 30)->default('pending');
            $table->string('reference')->unique();
            $table->json('request_payload')->nullable();
            $table->json('response_payload')->nullable();
            $table->timestamp('requested_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['customer_id', 'type', 'status']);
        });

        Schema::create('businesses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('rc_number')->nullable();
            $table->string('sector')->nullable();
            $table->string('address')->nullable();
            $table->decimal('monthly_revenue', 15, 2)->default(0);
            $table->unsignedSmallInteger('years_operating')->nullable();
            $table->unsignedSmallInteger('employees')->nullable();
            $table->timestamps();
        });

        Schema::create('guarantors', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('full_name');
            $table->string('phone', 30);
            $table->string('email')->nullable();
            $table->string('relationship', 60);
            $table->string('occupation')->nullable();
            $table->string('employer')->nullable();
            $table->string('address')->nullable();
            $table->string('id_type', 40)->nullable();
            $table->string('id_last4', 4)->nullable();
            $table->string('status', 20)->default('pending');
            $table->timestamp('consent_at')->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('verification_notes')->nullable();
            $table->timestamps();
            $table->index(['customer_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('guarantors');
        Schema::dropIfExists('businesses');
        Schema::dropIfExists('verification_requests');
        Schema::dropIfExists('customer_kyc_records');
        Schema::dropIfExists('customer_documents');
        Schema::dropIfExists('provider_integrations');
        Schema::dropIfExists('customer_consents');
        Schema::dropIfExists('customer_addresses');
        Schema::dropIfExists('customers');
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('role_id');
            $table->dropConstrainedForeignId('branch_id');
            $table->dropColumn(['phone', 'staff_code', 'status', 'two_factor_enabled', 'last_login_at']);
        });
        Schema::dropIfExists('permission_role');
        Schema::dropIfExists('permissions');
        Schema::dropIfExists('roles');
        Schema::dropIfExists('branches');
    }
};
