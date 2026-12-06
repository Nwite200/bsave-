<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CustomerAddress extends Model
{
    protected $fillable = array (
  0 => 'customer_id',
  1 => 'type',
  2 => 'line1',
  3 => 'line2',
  4 => 'city',
  5 => 'state',
  6 => 'country',
  7 => 'postal_code',
  8 => 'is_primary',
  9 => 'verified_at',
);

    protected function casts(): array
    {
        return array (
  'is_primary' => 'boolean',
  'verified_at' => 'datetime',
);
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
