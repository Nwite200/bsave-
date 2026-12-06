<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MessageTemplate extends Model
{
    protected $fillable = array (
  0 => 'key',
  1 => 'channel',
  2 => 'name',
  3 => 'subject',
  4 => 'body',
  5 => 'is_active',
);

    protected function casts(): array
    {
        return array (
  'is_active' => 'boolean',
);
    }
}
