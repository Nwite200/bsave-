<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LoanApproval extends Model
{
    protected $fillable = array (
  0 => 'loan_application_id',
  1 => 'level',
  2 => 'approver_id',
  3 => 'decision',
  4 => 'notes',
  5 => 'decided_at',
);

    protected function casts(): array
    {
        return array (
  'decided_at' => 'datetime',
);
    }

    public function application()
    {
        return $this->belongsTo(LoanApplication::class, 'loan_application_id');
    }

    public function approver()
    {
        return $this->belongsTo(User::class, 'approver_id');
    }
}
