<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DailySavingsAccount extends Model
{
    protected $fillable = ['customer_id', 'account_number', 'balance', 'daily_target', 'status', 'start_date', 'cycle_days', 'monthly_deduction', 'next_settlement_date', 'officer_id'];
    protected function casts(): array { return ['balance' => 'decimal:2', 'daily_target' => 'decimal:2', 'monthly_deduction' => 'decimal:2', 'start_date' => 'date', 'next_settlement_date' => 'date']; }
    public function customer() { return $this->belongsTo(Customer::class); }
    public function transactions() { return $this->hasMany(DailySavingsTransaction::class, 'account_id')->latest(); }
}
