<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SavingsContribution extends Model
{
    protected $fillable = array (
  0 => 'savings_goal_id',
  1 => 'customer_id',
  2 => 'amount',
  3 => 'source',
  4 => 'status',
  5 => 'contributed_at',
  6 => 'note',
);

    protected function casts(): array
    {
        return array (
  'amount' => 'decimal:2',
  'contributed_at' => 'date',
);
    }

    public function goal()
    {
        return $this->belongsTo(SavingsGoal::class, 'savings_goal_id');
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
