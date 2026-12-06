<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LoanTransaction extends Model
{
    protected $fillable = array (
  0 => 'loan_id',
  1 => 'customer_id',
  2 => 'type',
  3 => 'amount',
  4 => 'reference',
  5 => 'idempotency_key',
  6 => 'provider',
  7 => 'provider_reference',
  8 => 'status',
  9 => 'posted_by',
  10 => 'posted_at',
  11 => 'reversed_by',
  12 => 'reversal_of_id',
  13 => 'notes',
  14 => 'metadata',
);

    protected function casts(): array
    {
        return array (
  'amount' => 'decimal:2',
  'posted_at' => 'datetime',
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
