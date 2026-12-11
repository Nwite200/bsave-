<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AlatPayWebhookEvent extends Model
{
    protected $table = 'alatpay_webhook_events';

    protected $fillable = [
        'event_type', 'signature_valid', 'ip', 'payload', 'headers', 'processed_at', 'error',
    ];

    protected function casts(): array
    {
        return [
            'signature_valid' => 'boolean',
            'payload' => 'array',
            'headers' => 'array',
            'processed_at' => 'datetime',
        ];
    }
}
