<?php

namespace App\Services;

use App\Models\SystemSetting;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Regulatory launch control. Live lending is off unless there is both an
 * approved regulatory status and a server-held compliance gate key. An ordinary
 * administrator cannot flip this switch: the key lives outside the database.
 */
class RegulatoryGate
{
    public const APPROVED_STATUSES = ['licensed', 'authorised_partner', 'sandbox_approved'];

    public function status(): string
    {
        return (string) SystemSetting::get('regulatory_status', 'unapproved');
    }

    public function liveLendingEnabled(): bool
    {
        return (bool) SystemSetting::get('live_lending_enabled', false)
            && in_array($this->status(), self::APPROVED_STATUSES, true)
            && filled(env('COMPLIANCE_GATE_KEY'));
    }

    public function savingsCollectionEnabled(): bool
    {
        return $this->liveLendingEnabled()
            && (bool) SystemSetting::get('savings_collection_enabled', false);
    }

    public function assertLiveLendingAllowed(): void
    {
        if (! $this->liveLendingEnabled()) {
            throw new HttpException(423, 'Live disbursement is disabled. Budget S Bank is operating in simulation mode until regulatory authorisation and the server-side compliance gate are in place.');
        }
    }

    public function assertSavingsCollectionAllowed(): void
    {
        if (! $this->savingsCollectionEnabled()) {
            throw new HttpException(423, 'Savings collection is not active. The planner records intentions only and does not accept deposits.');
        }
    }

    public function activate(string $complianceKey, string $status, int $userId): void
    {
        $expected = (string) env('COMPLIANCE_GATE_KEY');
        if ($expected === '' || ! hash_equals($expected, $complianceKey)) {
            throw new HttpException(403, 'Invalid compliance gate key. Activation requires an out-of-band key held by the compliance owner.');
        }

        if (! in_array($status, self::APPROVED_STATUSES, true)) {
            throw new HttpException(422, 'Unsupported regulatory status. Provide evidence of the licence or authorised partnership.');
        }

        SystemSetting::set('regulatory_status', $status, $userId);
        SystemSetting::set('live_lending_enabled', true, $userId);
        AuditLogger::record('regulatory.activated', 'Regulatory live-lending gate activated', null, [], [
            'status' => $status,
            'activated_by' => $userId,
            'at' => now()->toIso8601String(),
        ]);
    }

    public function deactivate(int $userId, string $reason): void
    {
        SystemSetting::set('regulatory_status', 'unapproved', $userId);
        SystemSetting::set('live_lending_enabled', false, $userId);
        AuditLogger::record('regulatory.deactivated', 'Regulatory live-lending gate disabled: '.$reason, null, [], [
            'reason' => $reason,
            'at' => now()->toIso8601String(),
        ]);
    }
}
