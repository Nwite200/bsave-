<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AiConversation extends Model
{
    protected $fillable = array (
  0 => 'user_id',
  1 => 'session_token',
  2 => 'mode',
  3 => 'title',
  4 => 'context',
);

    protected function casts(): array
    {
        return array (
  'context' => 'array',
);
    }

    public function messages()
    {
        return $this->hasMany(AiMessage::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
