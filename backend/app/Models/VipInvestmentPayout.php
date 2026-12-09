<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VipInvestmentPayout extends Model
{
    protected $fillable = [
        'vip_investment_id', 'reference', 'kind', 'sequence', 'amount', 'status',
        'sandbox_transaction_id', 'bank_journal_entry_id', 'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'sequence' => 'integer',
            'paid_at' => 'datetime',
        ];
    }

    public function investment()
    {
        return $this->belongsTo(VipInvestment::class, 'vip_investment_id');
    }

    public function transaction()
    {
        return $this->belongsTo(SandboxTransaction::class, 'sandbox_transaction_id');
    }
}
