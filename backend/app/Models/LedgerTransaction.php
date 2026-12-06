<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LedgerTransaction extends Model
{
    protected $fillable = [
        'is_test', 'reference', 'idempotency_key', 'type', 'description', 'amount', 'currency',
        'status', 'posted_by', 'posted_at', 'reversal_of_id', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'posted_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    public function entries()
    {
        return $this->hasMany(LedgerEntry::class);
    }

    public function postedBy()
    {
        return $this->belongsTo(User::class, 'posted_by');
    }
}
