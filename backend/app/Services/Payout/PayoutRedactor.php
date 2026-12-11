<?php

namespace App\Services\Payout;

class PayoutRedactor
{
    /**
     * Remove credentials, tokens and full account numbers before persistence.
     */
    public static function redact(array $payload): array
    {
        $sensitive = [
            'password', 'token', 'accesstoken', 'access_token', 'authorization',
            'accountnumber', 'account_number', 'bvn', 'encryptionkey', 'encryption_key', 'iv',
        ];

        $walk = function (array $node) use (&$walk, $sensitive) {
            foreach ($node as $key => $value) {
                if (is_array($value)) {
                    $node[$key] = $walk($value);
                    continue;
                }
                if (is_scalar($value) && in_array(strtolower((string) $key), $sensitive, true)) {
                    $string = (string) $value;
                    $node[$key] = strlen($string) > 6 ? substr($string, 0, 3).'****'.substr($string, -2) : '****';
                }
            }

            return $node;
        };

        return $walk($payload);
    }
}
