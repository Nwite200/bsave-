<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BankJournalEntry extends Model
{
    protected $table = 'bank_journal_entries';

    protected $fillable = [
        'reference', 'idempotency_key', 'type', 'description', 'amount',
        'status', 'posted_at', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'posted_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    public function lines()
    {
        return $this->hasMany(BankJournalLine::class, 'journal_entry_id');
    }
}
