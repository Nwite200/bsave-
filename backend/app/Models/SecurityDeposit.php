<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SecurityDeposit extends Model
{
    protected $fillable = [
        'reference', 'loan_id', 'customer_id', 'amount_required', 'amount_collected',
        'status', 'collected_at', 'refunded_at', 'refund_reference',
        'ledger_transaction_id', 'notes',
    ];

    protected function casts(): array
    {
        return [
            'amount_required' => 'decimal:2',
            'amount_collected' => 'decimal:2',
            'collected_at' => 'datetime',
            'refunded_at' => 'datetime',
        ];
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
