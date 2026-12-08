<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SavingsGoal extends Model
{
    protected $fillable = [
        'reference', 'customer_id', 'name', 'category', 'target_amount', 'sandbox_balance',
        'contribution_amount', 'contribution_frequency', 'target_date', 'status',
        'notes', 'property_details', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'target_amount' => 'decimal:2',
            'sandbox_balance' => 'decimal:2',
            'contribution_amount' => 'decimal:2',
            'target_date' => 'date',
            'property_details' => 'array',
            'completed_at' => 'datetime',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function contributions()
    {
        return $this->hasMany(SavingsContribution::class)->latest('contributed_at');
    }

    public function images()
    {
        return $this->hasMany(SavingsGoalImage::class)->orderBy('sort_order')->orderBy('id');
    }

    public function plannedTotal(): string
    {
        $total = '0.00';
        foreach ($this->contributions()->get() as $contribution) {
            $total = bcadd($total, (string) $contribution->amount, 2);
        }

        return $total;
    }

    public static function nextReference(): string
    {
        return 'BSG-'.str_pad((string) (static::count() + 1), 6, '0', STR_PAD_LEFT);
    }
}
