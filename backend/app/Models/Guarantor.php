<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Guarantor extends Model
{
    protected $fillable = [
        'customer_id', 'full_name', 'phone', 'email', 'relationship', 'occupation',
        'employer', 'address', 'id_type', 'id_last4', 'status', 'consent_at',
        'verified_by', 'verification_notes',
    ];

    protected $casts = ['consent_at' => 'datetime'];

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function applications()
    {
        return $this->hasMany(LoanApplication::class);
    }
}
