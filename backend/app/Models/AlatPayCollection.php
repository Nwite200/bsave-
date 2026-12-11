<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AlatPayCollection extends Model
{
    protected $table = 'alatpay_collections';

    protected $fillable = [
        'alatpay_wallet_id', 'customer_id', 'provider_transaction_id', 'amount',
        'narration', 'channel', 'status', 'paid_at', 'raw',
        'sandbox_transaction_id', 'bank_journal_entry_id', 'credited_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
            'credited_at' => 'datetime',
            'raw' => 'array',
        ];
    }

    public function wallet()
    {
        return $this->belongsTo(AlatPayWallet::class, 'alatpay_wallet_id');
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function transaction()
    {
        return $this->belongsTo(SandboxTransaction::class, 'sandbox_transaction_id');
    }
}
