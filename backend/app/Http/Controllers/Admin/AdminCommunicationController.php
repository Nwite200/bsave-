<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\CommunicationLog;
use App\Models\Customer;
use App\Models\MessageTemplate;
use App\Services\AuditLogger;
use App\Services\CommunicationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AdminCommunicationController extends Controller
{
    public function __construct(
        private readonly CommunicationService $communications,
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $logs = CommunicationLog::with(['customer:id,reference,first_name,last_name', 'loan:id,reference'])
            ->when($request->filled('channel'), fn ($q) => $q->where('channel', $request->string('channel')))
            ->when($request->filled('status'), fn ($q) => $q->where('status', $request->string('status')))
            ->latest()->paginate($request->integer('per_page', 20));

        return response()->json([
            'logs' => $logs,
            'templates' => MessageTemplate::orderBy('key')->get(),
            'providers' => \App\Models\ProviderIntegration::orderBy('type')->get()->map(fn ($p) => [
                'name' => $p->name, 'type' => $p->type, 'driver' => $p->driver,
                'is_enabled' => $p->is_enabled, 'environment' => $p->environment,
            ]),
            'delivery_mode' => [
                'email' => $this->communications->deliveryMode('email'),
                'sms' => $this->communications->deliveryMode('sms'),
                'whatsapp' => $this->communications->deliveryMode('whatsapp'),
                'note' => 'Unconfigured channels record queued messages only. No delivery is claimed.',
            ],
        ]);
    }

    public function updateTemplate(Request $request, MessageTemplate $template): JsonResponse
    {
        $data = $request->validate([
            'subject' => ['nullable', 'string', 'max:160'],
            'body' => ['required', 'string', 'max:4000'],
            'is_active' => ['boolean'],
        ]);

        $template->update($data);
        $this->audit->record('message_template.updated', "Message template {$template->key} updated", $template);

        return response()->json(['message' => 'Template updated.', 'data' => $template->fresh()]);
    }

    public function broadcast(Request $request): JsonResponse
    {
        $data = $request->validate([
            'channel' => ['required', 'in:in_app,email,sms'],
            'template_key' => ['required', 'exists:message_templates,key'],
            'audience' => ['required', 'in:all,overdue,verified'],
            'confirm' => ['accepted'],
        ]);

        $customers = Customer::query()
            ->when($data['audience'] === 'overdue', fn ($q) => $q->whereHas('loans', fn ($l) => $l->where('status', 'overdue')))
            ->when($data['audience'] === 'verified', fn ($q) => $q->where('kyc_status', 'verified'))
            ->limit(500)->get();

        if ($customers->isEmpty()) {
            throw ValidationException::withMessages(['audience' => 'No customers match this audience.']);
        }

        foreach ($customers as $customer) {
            $this->communications->send($customer, $data['channel'], $data['template_key'], [
                'name' => $customer->first_name,
            ], null, 'broadcast-'.$data['template_key'].'-'.$customer->id.'-'.now()->format('Ymd'));
        }

        $this->audit->record('communication.broadcast', 'Broadcast queued to '.$customers->count().' customers', null, [], [
            'channel' => $data['channel'], 'template' => $data['template_key'], 'audience' => $data['audience'],
        ]);

        return response()->json(['message' => 'Broadcast queued for '.$customers->count().' customers. Delivery is not confirmed unless a provider is configured.']);
    }
}
