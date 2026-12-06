<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Branch extends Model
{
    protected $fillable = array (
  0 => 'name',
  1 => 'code',
  2 => 'address',
  3 => 'phone',
  4 => 'is_active',
);

    protected function casts(): array
    {
        return array (
  'is_active' => 'boolean',
);
    }

    public function users()
    {
        return $this->hasMany(User::class);
    }
}
