<?php

namespace App\Services\Payout;

class PayoutResult
{
    public function __construct(
        public readonly string $status,
        public readonly ?string $providerReference = null,
        public readonly ?string $providerStatus = null,
        public readonly ?string $message = null,
        public readonly array $raw = [],
        public readonly ?string $code = null,
    ) {}

    public static function successful(?string $reference = null, ?string $message = null, array $raw = [], ?string $code = null): self
    {
        return new self('successful', $reference, 'successful', $message, $raw, $code);
    }

    public static function failed(?string $message = null, array $raw = [], ?string $code = null): self
    {
        return new self('failed', null, 'failed', $message, $raw, $code);
    }

    public static function unknown(?string $message = null, array $raw = [], ?string $code = null): self
    {
        return new self('unknown', null, 'unknown', $message, $raw, $code);
    }

    public static function processing(?string $reference = null, ?string $message = null, array $raw = [], ?string $code = null): self
    {
        return new self('processing', $reference, 'processing', $message, $raw, $code);
    }

    public static function reversed(?string $message = null, array $raw = [], ?string $code = null): self
    {
        return new self('reversed', null, 'reversed', $message, $raw, $code);
    }
}
