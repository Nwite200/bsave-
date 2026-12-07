<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SandboxAccount extends Model
{
    protected $fillable = [
        'customer_id', 'reference', 'account_number', 'account_name',
        'currency', 'ledger_balance', 'available_balance', 'status', 'is_sandbox',
    ];

    protected function casts(): array
    {
        return [
            'ledger_balance' => 'decimal:2',
            'available_balance' => 'decimal:2',
            'is_sandbox' => 'boolean',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function transactions()
    {
        return $this->hasMany(SandboxTransaction::class, 'account_id')->latest();
    }
}
