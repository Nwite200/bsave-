<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AiActionLog extends Model
{
    protected $fillable = array (
  0 => 'ai_conversation_id',
  1 => 'user_id',
  2 => 'action',
  3 => 'payload',
  4 => 'status',
  5 => 'result',
  6 => 'ip_address',
);

    protected function casts(): array
    {
        return array (
  'payload' => 'array',
  'result' => 'array',
);
    }

    public function conversation()
    {
        return $this->belongsTo(AiConversation::class, 'ai_conversation_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
