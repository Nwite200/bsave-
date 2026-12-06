<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class LoanProduct extends Model
{
    use HasFactory;

    protected $fillable = [
        'name', 'slug', 'category', 'description', 'min_amount', 'max_amount',
        'min_duration_months', 'max_duration_months', 'monthly_interest_rate',
        'insurance_rate', 'annual_charge_rate', 'security_deposit_rate',
        'repayment_frequency', 'requires_guarantor', 'is_active', 'effective_from', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'min_amount' => 'decimal:2',
            'max_amount' => 'decimal:2',
            'monthly_interest_rate' => 'decimal:4',
            'insurance_rate' => 'decimal:4',
            'annual_charge_rate' => 'decimal:4',
            'security_deposit_rate' => 'decimal:4',
            'requires_guarantor' => 'boolean',
            'is_active' => 'boolean',
            'effective_from' => 'date',
            'metadata' => 'array',
        ];
    }

    public function applications()
    {
        return $this->hasMany(LoanApplication::class);
    }

    public function pricing(): array
    {
        return [
            'monthly_interest_rate' => (string) $this->monthly_interest_rate,
            'insurance_rate' => (string) $this->insurance_rate,
            'annual_charge_rate' => (string) $this->annual_charge_rate,
            'security_deposit_rate' => (string) $this->security_deposit_rate,
            'repayment_frequency' => $this->repayment_frequency,
        ];
    }
}
