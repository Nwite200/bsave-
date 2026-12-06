<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class InsuranceRecord extends Model
{
    protected $fillable = array (
  0 => 'loan_id',
  1 => 'customer_id',
  2 => 'provider',
  3 => 'policy_number',
  4 => 'premium_amount',
  5 => 'cover_amount',
  6 => 'status',
  7 => 'starts_at',
  8 => 'ends_at',
  9 => 'metadata',
);

    protected function casts(): array
    {
        return array (
  'premium_amount' => 'decimal:2',
  'cover_amount' => 'decimal:2',
  'starts_at' => 'date',
  'ends_at' => 'date',
  'metadata' => 'array',
);
    }

    public function loan()
    {
        return $this->belongsTo(Loan::class);
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
