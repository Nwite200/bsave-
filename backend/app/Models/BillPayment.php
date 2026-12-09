<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BillPayment extends Model
{
    protected $fillable = [
        'customer_id', 'account_id', 'sandbox_transaction_id', 'reference', 'idempotency_key',
        'provider_code', 'provider_name', 'category', 'identifier', 'identifier_label',
        'meter_type', 'plan_code', 'plan_name', 'amount', 'fee', 'status', 'token', 'units',
        'customer_name', 'narration', 'metadata', 'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'fee' => 'decimal:2',
            'metadata' => 'array',
            'paid_at' => 'datetime',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function account()
    {
        return $this->belongsTo(SandboxAccount::class, 'account_id');
    }

    public function transaction()
    {
        return $this->belongsTo(SandboxTransaction::class, 'sandbox_transaction_id');
    }
}
