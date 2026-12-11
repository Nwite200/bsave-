<?php

namespace App\Services\Payout;

use InvalidArgumentException;

/**
 * AES/CBC/PKCS5Padding helper for Wema's payout API.
 *
 * PKCS#5 and PKCS#7 padding are identical for AES block sizes, and OpenSSL
 * applies PKCS#7 padding by default when OPENSSL_ZERO_PADDING is not set.
 *
 * The exact fields that Wema expects to be encrypted are not in the public
 * documentation; they are configured through WEMA_PAYOUT_ENCRYPT_FIELDS and
 * live calls remain gated by WEMA_PAYOUT_VERIFIED.
 */
class AesCbc
{
    public static function encrypt(string $plain, string $key, string $iv, string $encoding = 'raw'): string
    {
        [$key, $iv] = self::normalise($key, $iv, $encoding);

        return base64_encode((string) openssl_encrypt($plain, self::cipher($key), $key, OPENSSL_RAW_DATA, $iv));
    }

    public static function decrypt(string $encoded, string $key, string $iv, string $encoding = 'raw'): string
    {
        [$key, $iv] = self::normalise($key, $iv, $encoding);
        $plain = openssl_decrypt(base64_decode($encoded, true) ?: '', self::cipher($key), $key, OPENSSL_RAW_DATA, $iv);

        if ($plain === false) {
            throw new InvalidArgumentException('Could not decrypt the payout payload.');
        }

        return $plain;
    }

    /**
     * @return array{0:string,1:string}
     */
    private static function normalise(string $key, string $iv, string $encoding): array
    {
        if ($encoding === 'base64') {
            $key = base64_decode($key, true) ?: $key;
            $iv = base64_decode($iv, true) ?: $iv;
        }

        if (! in_array(strlen($key), [16, 24, 32], true)) {
            throw new InvalidArgumentException('The AES key must be 16, 24 or 32 bytes.');
        }
        if (strlen($iv) !== 16) {
            throw new InvalidArgumentException('The AES IV must be 16 bytes.');
        }

        return [$key, $iv];
    }

    private static function cipher(string $key): string
    {
        return match (strlen($key)) {
            32 => 'AES-256-CBC',
            24 => 'AES-192-CBC',
            default => 'AES-128-CBC',
        };
    }
}
