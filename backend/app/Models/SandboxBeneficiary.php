<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SandboxBeneficiary extends Model
{
    protected $fillable = ['customer_id', 'name', 'account_number', 'bank_name', 'status'];

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
