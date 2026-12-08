<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BankLedgerAccount extends Model
{
    protected $table = 'bank_ledger_accounts';
    protected $primaryKey = 'code';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = ['code', 'name', 'type', 'normal_balance'];

    public function lines()
    {
        return $this->hasMany(BankJournalLine::class, 'account_code', 'code');
    }
}
