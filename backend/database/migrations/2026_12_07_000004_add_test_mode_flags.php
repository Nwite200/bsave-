<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('loan_applications', function (Blueprint $table) {
            $table->boolean('is_test')->default(false)->after('status');
        });
        Schema::table('loans', function (Blueprint $table) {
            $table->boolean('is_test')->default(false)->after('status');
            $table->string('environment', 20)->default('simulation')->after('is_test');
        });
        Schema::table('payment_records', function (Blueprint $table) {
            $table->boolean('is_test')->default(false)->after('status');
        });
        Schema::table('ledger_transactions', function (Blueprint $table) {
            $table->boolean('is_test')->default(false)->after('status');
        });
    }

    public function down(): void
    {
        Schema::table('loan_applications', fn (Blueprint $t) => $t->dropColumn('is_test'));
        Schema::table('loans', fn (Blueprint $t) => $t->dropColumn(['is_test', 'environment']));
        Schema::table('payment_records', fn (Blueprint $t) => $t->dropColumn('is_test'));
        Schema::table('ledger_transactions', fn (Blueprint $t) => $t->dropColumn('is_test'));
    }
};
