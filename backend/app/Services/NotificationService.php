<?php

namespace App\Services;

use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\User;
use Illuminate\Support\Str;

class NotificationService
{
    public function inApp(User|Customer $recipient, string $title, string $body, string $type = 'general', array $data = []): AppNotification
    {
        $user = $recipient instanceof Customer ? $recipient->user : $recipient;

        return AppNotification::create([
            'id' => (string) Str::uuid(),
            'user_id' => $user->id,
            'type' => $type,
            'title' => $title,
            'body' => $body,
            'data' => $data,
            'channel' => 'in_app',
        ]);
    }
}
