<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SandboxTransaction extends Model
{
    protected $fillable = [
        'account_id', 'bank_journal_entry_id', 'reference', 'idempotency_key', 'type', 'direction',
        'amount', 'fee', 'balance_after', 'status', 'counterparty_account_id',
        'counterparty_name', 'counterparty_account_number', 'narration', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'fee' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'metadata' => 'array',
        ];
    }

    public function account()
    {
        return $this->belongsTo(SandboxAccount::class, 'account_id');
    }

    public function counterpartyAccount()
    {
        return $this->belongsTo(SandboxAccount::class, 'counterparty_account_id');
    }
}
