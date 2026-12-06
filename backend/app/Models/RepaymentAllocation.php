<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RepaymentAllocation extends Model
{
    protected $fillable = array (
  0 => 'payment_record_id',
  1 => 'loan_schedule_id',
  2 => 'component',
  3 => 'amount',
);

    protected function casts(): array
    {
        return array (
  'amount' => 'decimal:2',
);
    }

    public function payment()
    {
        return $this->belongsTo(PaymentRecord::class, 'payment_record_id');
    }

    public function schedule()
    {
        return $this->belongsTo(LoanSchedule::class, 'loan_schedule_id');
    }
}
