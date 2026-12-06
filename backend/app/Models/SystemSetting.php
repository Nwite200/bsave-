<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SystemSetting extends Model
{
    protected $fillable = [
        'key', 'value', 'type', 'group_name', 'label', 'description', 'is_public', 'updated_by',
    ];

    protected $casts = ['is_public' => 'boolean'];

    public static function get(string $key, mixed $default = null): mixed
    {
        $setting = static::where('key', $key)->first();
        if (! $setting) {
            return $default;
        }

        return match ($setting->type) {
            'boolean' => filter_var($setting->value, FILTER_VALIDATE_BOOLEAN),
            'integer' => (int) $setting->value,
            'decimal' => (float) $setting->value,
            'json' => json_decode((string) $setting->value, true),
            default => $setting->value,
        };
    }

    public static function set(string $key, mixed $value, ?int $userId = null): void
    {
        $setting = static::firstOrNew(['key' => $key]);
        $setting->fill([
            'value' => is_array($value) ? json_encode($value) : (is_bool($value) ? ($value ? '1' : '0') : (string) $value),
            'updated_by' => $userId ?? $setting->updated_by,
        ])->save();
    }

    public static function publicPayload(): array
    {
        return static::where('is_public', true)->get()->mapWithKeys(function ($s) {
            $value = match ($s->type) {
                'boolean' => filter_var($s->value, FILTER_VALIDATE_BOOLEAN),
                'integer' => (int) $s->value,
                'decimal' => (float) $s->value,
                'json' => json_decode((string) $s->value, true),
                default => $s->value,
            };

            return [$s->key => $value];
        })->all();
    }
}
