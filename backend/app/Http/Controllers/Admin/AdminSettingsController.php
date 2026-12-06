<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\SystemSetting;
use App\Services\AuditLogger;
use App\Services\RegulatoryGate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AdminSettingsController extends Controller
{
    private const PROTECTED_KEYS = ['regulatory_status', 'live_lending_enabled', 'savings_collection_enabled'];

    public function __construct(
        private readonly AuditLogger $audit,
        private readonly RegulatoryGate $gate,
    ) {}

    public function index(): JsonResponse
    {
        return response()->json([
            'data' => SystemSetting::orderBy('group_name')->orderBy('label')->get(),
            'groups' => SystemSetting::distinct()->pluck('group_name'),
            'regulatory' => [
                'status' => $this->gate->status(),
                'live_lending_enabled' => $this->gate->liveLendingEnabled(),
                'compliance_gate_configured' => filled(env('COMPLIANCE_GATE_KEY')),
                'approved_statuses' => RegulatoryGate::APPROVED_STATUSES,
            ],
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'settings' => ['required', 'array'],
            'settings.*.key' => ['required', 'string', 'exists:system_settings,key'],
            'settings.*.value' => ['nullable'],
        ]);

        DB::transaction(function () use ($data, $request) {
            foreach ($data['settings'] as $entry) {
                if (in_array($entry['key'], self::PROTECTED_KEYS, true)) {
                    throw ValidationException::withMessages(['settings' => "{$entry['key']} is protected and can only be changed through the regulatory gate."]);
                }
                $setting = SystemSetting::where('key', $entry['key'])->firstOrFail();
                $this->castAndValidate($setting, $entry['value']);
                $old = $setting->value;
                $setting->update([
                    'value' => is_array($entry['value']) ? json_encode($entry['value']) : (is_bool($entry['value']) ? ($entry['value'] ? '1' : '0') : (string) $entry['value']),
                    'updated_by' => $request->user()->id,
                ]);
                $this->audit->record('setting.updated', "Setting {$setting->key} updated", $setting, ['value' => $old], ['value' => $setting->value]);
            }
        });

        return response()->json(['message' => 'Settings saved.', 'data' => SystemSetting::orderBy('group_name')->get()]);
    }

    public function activate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'compliance_key' => ['required', 'string'],
            'status' => ['required', 'string'],
            'confirm' => ['accepted'],
        ]);

        $this->gate->activate($data['compliance_key'], $data['status'], $request->user()->id);

        return response()->json(['message' => 'Live lending gate activated. This action is audit logged.', 'regulatory_status' => $this->gate->status()]);
    }

    public function deactivate(Request $request): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:10', 'max:1000']]);
        $this->gate->deactivate($request->user()->id, $data['reason']);

        return response()->json(['message' => 'Live lending disabled.', 'regulatory_status' => $this->gate->status()]);
    }

    private function castAndValidate(SystemSetting $setting, mixed $value): void
    {
        match ($setting->type) {
            'boolean' => abort_unless(in_array($value, [true, false, 1, 0, '1', '0'], true), 422, "{$setting->key} must be boolean."),
            'integer' => abort_unless(is_numeric($value) && (int) $value == $value, 422, "{$setting->key} must be an integer."),
            'decimal' => abort_unless(is_numeric($value), 422, "{$setting->key} must be numeric."),
            'json' => abort_unless(is_array($value), 422, "{$setting->key} must be a JSON object or array."),
            default => abort_unless(is_scalar($value) || $value === null, 422, "{$setting->key} must be text."),
        };
    }
}
