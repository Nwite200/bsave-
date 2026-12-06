<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CustomerConsent extends Model
{
    protected $fillable = array (
  0 => 'customer_id',
  1 => 'type',
  2 => 'version',
  3 => 'granted',
  4 => 'ip_address',
  5 => 'user_agent',
  6 => 'granted_at',
  7 => 'revoked_at',
);

    protected function casts(): array
    {
        return array (
  'granted' => 'boolean',
  'granted_at' => 'datetime',
  'revoked_at' => 'datetime',
);
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
