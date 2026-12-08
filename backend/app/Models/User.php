<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory;

    protected $fillable = [
        'name', 'email', 'password', 'phone', 'role_id', 'branch_id',
        'staff_code', 'status', 'two_factor_enabled',
    ];

    protected $hidden = ['password', 'transaction_pin_hash', 'remember_token', 'two_factor_secret'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'last_login_at' => 'datetime',
            'two_factor_enabled' => 'boolean',
        ];
    }

    public function role()
    {
        return $this->belongsTo(Role::class);
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function customer()
    {
        return $this->hasOne(Customer::class);
    }

    public function webauthnCredentials()
    {
        return $this->hasMany(WebAuthnCredential::class);
    }

    public function notifications()
    {
        return $this->hasMany(AppNotification::class);
    }

    public function roleSlug(): string
    {
        return $this->role?->slug ?? 'customer';
    }

    public function isCustomer(): bool
    {
        return $this->roleSlug() === 'customer';
    }

    public function hasPermission(string $permission): bool
    {
        if ($this->roleSlug() === 'super_admin') {
            return true;
        }

        return $this->role?->permissions()->where('slug', $permission)->exists() ?? false;
    }

    public function permissionSlugs(): array
    {
        if ($this->roleSlug() === 'super_admin') {
            return Permission::pluck('slug')->all();
        }

        return $this->role?->permissions()->pluck('slug')->all() ?? [];
    }

    public function canAccessAdmin(): bool
    {
        return ! $this->isCustomer() && $this->hasPermission('dashboard.view');
    }

    public function initials(): string
    {
        return collect(explode(' ', $this->name))->filter()->take(2)
            ->map(fn ($p) => mb_strtoupper(mb_substr($p, 0, 1)))->implode('');
    }
}
