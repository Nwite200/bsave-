<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Store deterministic fingerprints for duplicate detection without keeping raw
 * BVN/NIN values. The raw value is used transiently for the provider request and
 * is never persisted by Budget S.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_kyc_records', function (Blueprint $table) {
            $table->string('bvn_fingerprint', 64)->nullable()->unique()->after('bvn_last4');
            $table->string('nin_fingerprint', 64)->nullable()->unique()->after('nin_last4');
            $table->timestamp('face_captured_at')->nullable()->after('liveness_status');
        });
    }

    public function down(): void
    {
        Schema::table('customer_kyc_records', function (Blueprint $table) {
            $table->dropUnique(['bvn_fingerprint']);
            $table->dropUnique(['nin_fingerprint']);
            $table->dropColumn(['bvn_fingerprint', 'nin_fingerprint', 'face_captured_at']);
        });
    }
};
