<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VipInvestment extends Model
{
    protected $fillable = [
        'reference', 'idempotency_key', 'customer_id', 'sandbox_account_id', 'sandbox_transaction_id',
        'principal', 'monthly_rate', 'tenor_months', 'monthly_payout', 'total_return',
        'total_paid', 'payouts_made', 'status', 'started_at', 'maturity_at',
        'next_payout_at', 'principal_returned_at', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'principal' => 'decimal:2',
            'monthly_rate' => 'decimal:6',
            'monthly_payout' => 'decimal:2',
            'total_return' => 'decimal:2',
            'total_paid' => 'decimal:2',
            'tenor_months' => 'integer',
            'payouts_made' => 'integer',
            'started_at' => 'datetime',
            'maturity_at' => 'datetime',
            'next_payout_at' => 'datetime',
            'principal_returned_at' => 'datetime',
            'completed_at' => 'datetime',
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

    public function payouts()
    {
        return $this->hasMany(VipInvestmentPayout::class)->orderBy('sequence');
    }

    public static function nextReference(): string
    {
        return 'VIP-'.str_pad((string) (static::count() + 1), 6, '0', STR_PAD_LEFT);
    }
}
