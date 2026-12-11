<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PayoutEvent extends Model
{
    protected $fillable = [
        'payout_request_id', 'event', 'from_status', 'to_status', 'message', 'payload', 'actor_id',
    ];

    protected function casts(): array
    {
        return ['payload' => 'array'];
    }

    public function payout()
    {
        return $this->belongsTo(PayoutRequest::class, 'payout_request_id');
    }
}
