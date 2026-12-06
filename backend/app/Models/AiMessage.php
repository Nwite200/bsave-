<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AiMessage extends Model
{
    protected $fillable = array (
  0 => 'ai_conversation_id',
  1 => 'role',
  2 => 'content',
  3 => 'intent',
  4 => 'metadata',
);

    protected function casts(): array
    {
        return array (
  'metadata' => 'array',
);
    }

    public function conversation()
    {
        return $this->belongsTo(AiConversation::class, 'ai_conversation_id');
    }
}
