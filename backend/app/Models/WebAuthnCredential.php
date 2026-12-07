<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class WebAuthnCredential extends Model
{
    protected $table = 'webauthn_credentials';

    protected $fillable = ['user_id', 'name', 'credential_id', 'public_key', 'counter', 'aaguid', 'transports', 'last_used_at'];

    protected function casts(): array
    {
        return ['transports' => 'array', 'last_used_at' => 'datetime'];
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
