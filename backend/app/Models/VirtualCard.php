<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VirtualCard extends Model
{
    protected $fillable = [
        'customer_id', 'account_id', 'reference', 'name_on_card', 'brand', 'design',
        'pan', 'last4', 'expiry_month', 'expiry_year', 'cvv', 'status', 'spend_limit',
        'currency', 'metadata', 'frozen_at', 'terminated_at',
    ];

    protected $hidden = ['pan', 'cvv'];

    protected function casts(): array
    {
        return [
            'pan' => 'encrypted',
            'cvv' => 'encrypted',
            'spend_limit' => 'decimal:2',
            'metadata' => 'array',
            'frozen_at' => 'datetime',
            'terminated_at' => 'datetime',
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
}
