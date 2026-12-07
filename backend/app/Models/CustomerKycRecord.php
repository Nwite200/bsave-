<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CustomerKycRecord extends Model
{
    protected $table = 'customer_kyc_records';

    protected $fillable = [
        'customer_id', 'nin_last4', 'bvn_last4', 'nin_fingerprint', 'bvn_fingerprint', 'nin_status', 'bvn_status',
        'liveness_status', 'face_captured_at', 'address_status', 'document_status', 'overall_status',
        'provider_reference', 'metadata', 'reviewed_by', 'review_notes', 'verified_at',
    ];

    protected function casts(): array
    {
        return ['metadata' => 'array', 'verified_at' => 'datetime', 'face_captured_at' => 'datetime'];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
