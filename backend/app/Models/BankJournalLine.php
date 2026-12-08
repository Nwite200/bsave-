<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BankJournalLine extends Model
{
    protected $table = 'bank_journal_lines';

    protected $fillable = ['journal_entry_id', 'account_code', 'debit', 'credit', 'memo'];

    protected function casts(): array
    {
        return ['debit' => 'decimal:2', 'credit' => 'decimal:2'];
    }

    public function entry()
    {
        return $this->belongsTo(BankJournalEntry::class, 'journal_entry_id');
    }

    public function account()
    {
        return $this->belongsTo(BankLedgerAccount::class, 'account_code', 'code');
    }
}
