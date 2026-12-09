<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DailySavingsAccount extends Model
{
    protected $fillable = ['customer_id', 'account_number', 'balance', 'daily_target', 'status'];
    protected function casts(): array { return ['balance' => 'decimal:2', 'daily_target' => 'decimal:2']; }
    public function customer() { return $this->belongsTo(Customer::class); }
    public function transactions() { return $this->hasMany(DailySavingsTransaction::class, 'account_id')->latest(); }
}
