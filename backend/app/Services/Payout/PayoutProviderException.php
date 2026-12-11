<?php

namespace App\Services\Payout;

use RuntimeException;

class PayoutProviderException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly bool $unknown = false,
        public readonly ?string $providerCode = null,
        public readonly array $response = [],
    ) {
        parent::__construct($message);
    }
}
