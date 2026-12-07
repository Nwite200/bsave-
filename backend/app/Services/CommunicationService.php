<?php

namespace App\Services;

use App\Models\CommunicationLog;
use App\Models\Customer;
use App\Models\MessageTemplate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Channel adapters are deliberately explicit about their mode. In Phase 1 the
 * log/mock driver records messages and never claims a provider delivered them.
 * Real SMS/WhatsApp/email drivers are activated through provider_integrations.
 */
class CommunicationService
{
    public function send(
        ?Customer $customer,
        string $channel,
        string $templateKey,
        array $variables = [],
        ?int $loanId = null,
        ?string $dedupeKey = null,
        ?string $recipientOverride = null
    ): CommunicationLog {
        if ($dedupeKey && CommunicationLog::where('dedupe_key', $dedupeKey)->exists()) {
            return CommunicationLog::where('dedupe_key', $dedupeKey)->first();
        }

        $template = MessageTemplate::where('key', $templateKey)->where('is_active', true)->first();
        $subject = $template?->subject;
        $body = $template?->body ?? 'You have a new message from Budget S Bank.';

        foreach ($variables as $key => $value) {
            $body = str_replace('{{'.$key.'}}', (string) $value, $body);
            $subject = $subject ? str_replace('{{'.$key.'}}', (string) $value, $subject) : null;
        }

        $recipient = $recipientOverride ?: match ($channel) {
            'email' => $customer?->email ?? '',
            'sms', 'whatsapp' => $customer?->phone ?? '',
            default => (string) ($customer?->user_id ?? ''),
        };

        $log = CommunicationLog::create([
            'customer_id' => $customer?->id,
            'loan_id' => $loanId,
            'channel' => $channel,
            'template_key' => $templateKey,
            'recipient_masked' => $this->mask($recipient),
            'subject' => $subject,
            'body' => $body,
            'status' => 'queued',
            'provider' => $this->providerFor($channel),
            'scheduled_for' => now(),
            'dedupe_key' => $dedupeKey,
            'metadata' => ['delivery_mode' => $this->deliveryMode($channel)],
        ]);

        // The log driver is the only enabled adapter in Phase 1. It does not
        // simulate provider delivery; it records a queued communication.
        $log->update(['status' => 'queued', 'attempts' => 1]);

        Log::info('Communication queued', [
            'channel' => $channel,
            'template' => $templateKey,
            'recipient' => $log->recipient_masked,
            'mode' => $this->deliveryMode($channel),
        ]);

        return $log;
    }

    public function providerFor(string $channel): string
    {
        return match ($channel) {
            'email' => 'laravel_mail',
            'sms' => 'sandbox_sms',
            'whatsapp' => 'sandbox_whatsapp',
            default => 'in_app',
        };
    }

    public function deliveryMode(string $channel): string
    {
        $integration = \App\Models\ProviderIntegration::where('type', $channel)->where('is_enabled', true)->first();

        return $integration ? $integration->environment : 'not_configured_log_only';
    }

    public function mask(string $value): string
    {
        if (str_contains($value, '@')) {
            [$name, $domain] = explode('@', $value, 2);

            return Str::substr($name, 0, 2).'***@'.$domain;
        }

        return Str::substr($value, 0, 3).str_repeat('*', max(0, strlen($value) - 6)).Str::substr($value, -3);
    }
}
