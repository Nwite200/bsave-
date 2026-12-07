<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Lead extends Model
{
    protected $fillable = ['reference', 'name', 'phone', 'email', 'interest_type', 'message', 'preferred_contact', 'consent', 'source_page', 'ai_conversation_id', 'summary', 'status', 'assigned_to', 'metadata'];

    protected function casts(): array
    {
        return ['consent' => 'boolean', 'metadata' => 'array'];
    }

    public function assignee()
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function conversation()
    {
        return $this->belongsTo(AiConversation::class, 'ai_conversation_id');
    }

    public static function nextReference(): string
    {
        return 'BSL-LEAD-'.str_pad((string) (static::count() + 1), 6, '0', STR_PAD_LEFT);
    }
}
