<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContactMessage extends Model
{
    protected $fillable = array (
  0 => 'name',
  1 => 'email',
  2 => 'phone',
  3 => 'subject',
  4 => 'message',
  5 => 'status',
);

    protected function casts(): array
    {
        return array (
);
    }
}
