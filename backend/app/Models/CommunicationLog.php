<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CommunicationLog extends Model
{
    protected $fillable = array (
  0 => 'customer_id',
  1 => 'loan_id',
  2 => 'channel',
  3 => 'template_key',
  4 => 'recipient_masked',
  5 => 'subject',
  6 => 'body',
  7 => 'status',
  8 => 'provider',
  9 => 'provider_message_id',
  10 => 'error',
  11 => 'scheduled_for',
  12 => 'sent_at',
  13 => 'attempts',
  14 => 'dedupe_key',
  15 => 'metadata',
);

    protected function casts(): array
    {
        return array (
  'scheduled_for' => 'datetime',
  'sent_at' => 'datetime',
  'metadata' => 'array',
  'attempts' => 'integer',
);
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function loan()
    {
        return $this->belongsTo(Loan::class);
    }
}
