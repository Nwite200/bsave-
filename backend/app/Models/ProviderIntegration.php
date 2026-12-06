<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProviderIntegration extends Model
{
    protected $fillable = array (
  0 => 'name',
  1 => 'type',
  2 => 'driver',
  3 => 'is_enabled',
  4 => 'environment',
  5 => 'credentials',
  6 => 'config',
  7 => 'supported_checks',
);

    protected function casts(): array
    {
        return array (
  'is_enabled' => 'boolean',
  'credentials' => 'encrypted:array',
  'config' => 'array',
  'supported_checks' => 'array',
);
    }
}
