<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LedgerAccount extends Model
{
    protected $fillable = array (
  0 => 'code',
  1 => 'name',
  2 => 'type',
  3 => 'normal_balance',
  4 => 'is_system',
);

    protected function casts(): array
    {
        return array (
  'is_system' => 'boolean',
);
    }

    public function entries()
    {
        return $this->hasMany(LedgerEntry::class);
    }
}
