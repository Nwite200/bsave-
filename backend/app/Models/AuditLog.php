<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    protected $fillable = array (
  0 => 'user_id',
  1 => 'action',
  2 => 'auditable_type',
  3 => 'auditable_id',
  4 => 'description',
  5 => 'old_values',
  6 => 'new_values',
  7 => 'ip_address',
  8 => 'user_agent',
  9 => 'request_id',
);

    protected function casts(): array
    {
        return array (
  'old_values' => 'array',
  'new_values' => 'array',
);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
