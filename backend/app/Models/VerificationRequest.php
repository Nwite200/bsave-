<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VerificationRequest extends Model
{
    protected $fillable = array (
  0 => 'customer_id',
  1 => 'provider_integration_id',
  2 => 'consent_id',
  3 => 'type',
  4 => 'status',
  5 => 'reference',
  6 => 'request_payload',
  7 => 'response_payload',
  8 => 'requested_at',
  9 => 'completed_at',
);

    protected function casts(): array
    {
        return array (
  'request_payload' => 'array',
  'response_payload' => 'array',
  'requested_at' => 'datetime',
  'completed_at' => 'datetime',
);
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function provider()
    {
        return $this->belongsTo(ProviderIntegration::class, 'provider_integration_id');
    }
}
