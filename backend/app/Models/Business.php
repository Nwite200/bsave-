<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Business extends Model
{
    protected $fillable = array (
  0 => 'customer_id',
  1 => 'name',
  2 => 'rc_number',
  3 => 'sector',
  4 => 'address',
  5 => 'monthly_revenue',
  6 => 'years_operating',
  7 => 'employees',
);

    protected function casts(): array
    {
        return array (
  'monthly_revenue' => 'decimal:2',
);
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }
}
