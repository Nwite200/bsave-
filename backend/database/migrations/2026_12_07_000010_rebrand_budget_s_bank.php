<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Apply the Budget S Bank rebrand to existing installations. The seeder only
 * affects fresh databases, so current brand settings are migrated in place.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('system_settings')
            ->where('key', 'brand_name')
            ->where('value', 'Budget S')
            ->update(['value' => 'Budget S Bank', 'updated_at' => now()]);

        DB::table('system_settings')
            ->where('key', 'legal_name')
            ->whereIn('value', ['Budget S', 'Budget S Bank'])
            ->update(['value' => 'Budget Save International Limited', 'updated_at' => now()]);
    }

    public function down(): void
    {
        DB::table('system_settings')
            ->where('key', 'brand_name')
            ->where('value', 'Budget S Bank')
            ->update(['value' => 'Budget S', 'updated_at' => now()]);

        DB::table('system_settings')
            ->where('key', 'legal_name')
            ->where('value', 'Budget Save International Limited')
            ->update(['value' => 'Budget S', 'updated_at' => now()]);
    }
};
