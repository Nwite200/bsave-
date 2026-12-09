<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DailySavingsTransaction extends Model
{
    protected $fillable = ['account_id', 'customer_id', 'agent_id', 'reference', 'idempotency_key', 'amount', 'type', 'balance_after', 'narration', 'status', 'receipt_number', 'collection_date', 'remittance_id'];
    protected function casts(): array { return ['amount' => 'decimal:2', 'balance_after' => 'decimal:2', 'collection_date' => 'date']; }
    public function agent() { return $this->belongsTo(User::class, 'agent_id'); }
    public function customer() { return $this->belongsTo(Customer::class); }
}
