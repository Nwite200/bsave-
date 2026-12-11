<?php

namespace App\Exceptions;

use RuntimeException;

class AlatPayException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly ?int $status = null,
        public readonly ?array $response = null,
    ) {
        parent::__construct($message);
    }
}
