<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AlatPayWallet extends Model
{
    protected $table = 'alatpay_wallets';

    protected $fillable = [
        'customer_id', 'business_id', 'static_wallet_id', 'otp_tracking_id',
        'account_number', 'account_name', 'bank_name', 'bank_code', 'wallet_type',
        'status', 'last_synced_at', 'last_error', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'last_synced_at' => 'datetime',
            'metadata' => 'array',
            'wallet_type' => 'integer',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function collections()
    {
        return $this->hasMany(AlatPayCollection::class, 'alatpay_wallet_id')->latest('paid_at');
    }

    public function isActive(): bool
    {
        return $this->status === 'active' && filled($this->account_number);
    }

    public function isPendingOtp(): bool
    {
        return $this->status === 'otp_pending';
    }
}
