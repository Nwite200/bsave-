<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class TransactionPinService
{
    public function isSet(User $user): bool
    {
        return filled($user->transaction_pin_hash);
    }

    public function set(User $user, string $password, string $pin): void
    {
        if (! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages(['current_password' => 'Your account password is incorrect.']);
        }
        if (! preg_match('/^\d{4}$/', $pin)) {
            throw ValidationException::withMessages(['pin' => 'The transaction PIN must be exactly 4 digits.']);
        }
        if (in_array($pin, ['0000', '1111', '1234', '4321', '9999'], true)) {
            throw ValidationException::withMessages(['pin' => 'Choose a less predictable transaction PIN.']);
        }

        $user->forceFill([
            'transaction_pin_hash' => Hash::make($pin),
            'transaction_pin_set_at' => now(),
        ])->save();
    }

    public function verify(User $user, ?string $pin): void
    {
        if (! $this->isSet($user)) {
            throw ValidationException::withMessages([
                'transaction_pin' => 'Set a transaction PIN before moving money.',
            ]);
        }
        if (! $pin || ! preg_match('/^\d{4}$/', $pin) || ! Hash::check($pin, (string) $user->transaction_pin_hash)) {
            throw ValidationException::withMessages([
                'transaction_pin' => 'The transaction PIN is incorrect.',
            ]);
        }
    }
}
