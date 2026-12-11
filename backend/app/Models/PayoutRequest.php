<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PayoutRequest extends Model
{
    public const STATUSES = ['pending', 'processing', 'successful', 'failed', 'unknown', 'reversed'];

    protected $fillable = [
        'reference', 'idempotency_key', 'customer_id', 'user_id', 'sandbox_account_id',
        'type', 'bank_code', 'bank_name', 'account_number', 'account_name',
        'amount', 'fee', 'narration', 'status', 'provider', 'provider_reference',
        'provider_status', 'provider_message', 'request_payload', 'response_payload',
        'attempts', 'reserved_at', 'submitted_at', 'completed_at', 'reversed_at',
        'wallet_transaction_id', 'journal_entry_id', 'reversal_transaction_id',
        'reversal_journal_entry_id',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'fee' => 'decimal:2',
            'attempts' => 'integer',
            'request_payload' => 'array',
            'response_payload' => 'array',
            'reserved_at' => 'datetime',
            'submitted_at' => 'datetime',
            'completed_at' => 'datetime',
            'reversed_at' => 'datetime',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function account()
    {
        return $this->belongsTo(SandboxAccount::class, 'sandbox_account_id');
    }

    public function walletTransaction()
    {
        return $this->belongsTo(SandboxTransaction::class, 'wallet_transaction_id');
    }

    public function reversalTransaction()
    {
        return $this->belongsTo(SandboxTransaction::class, 'reversal_transaction_id');
    }

    public function events()
    {
        return $this->hasMany(PayoutEvent::class)->latest();
    }

    public function isFinal(): bool
    {
        return in_array($this->status, ['successful', 'failed', 'reversed'], true);
    }

    public static function nextReference(): string
    {
        return 'WPO-'.now()->format('Ymd').'-'.strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
    }
}
