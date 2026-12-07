<?php

namespace Database\Seeders;

use App\Models\SystemSetting;
use Illuminate\Database\Seeder;

class SettingsSeeder extends Seeder
{
    public function run(): void
    {
        $settings = [
            ['brand_name', 'Budget S Bank', 'string', 'brand', 'Brand name', 'Configurable product name shown across the platform.', true],
            ['legal_name', 'Budget Save International Limited', 'string', 'brand', 'Registered business name', 'Used on legal and agreement content.', true],
            ['tagline', 'Plan boldly. Borrow responsibly. Grow steadily.', 'string', 'brand', 'Tagline', 'Short brand line.', true],
            ['logo_url', '/brand/budget-save-logo.png', 'string', 'brand', 'Logo URL', 'Official logo asset path.', true],
            ['support_email', 'support@budgets.ng', 'string', 'brand', 'Support email', 'Public support email.', true],
            ['support_phone', '+234 800 000 0000', 'string', 'brand', 'Support phone', 'Public support phone.', true],
            ['company_address', 'Lagos, Nigeria', 'string', 'brand', 'Business address', 'Public address.', true],
            ['currency', 'NGN', 'string', 'finance', 'Operating currency', 'Initial currency is NGN.', true],
            ['currency_symbol', '₦', 'string', 'finance', 'Currency symbol', 'Display symbol.', true],
            ['min_principal', '10000', 'decimal', 'finance', 'Minimum principal', 'Public calculator floor.', true],
            ['max_principal', '50000000', 'decimal', 'finance', 'Maximum principal', 'Public calculator ceiling.', true],
            ['deposit_withheld_from_principal', '1', 'boolean', 'finance', 'Withhold security deposit', 'Whether the refundable deposit is withheld from principal at disbursement.', false],
            ['reminder_channels', '["in_app","email"]', 'json', 'notifications', 'Reminder channels', 'Channels used by the scheduled reminder engine.', false],
            ['reminder_send_window', '08:00-18:00', 'string', 'notifications', 'Allowed send window', 'Operational reminder window (WAT).', false],
            ['regulatory_status', 'unapproved', 'string', 'compliance', 'Regulatory status', 'unapproved, licensed, authorised_partner or sandbox_approved.', false],
            ['live_lending_enabled', '0', 'boolean', 'compliance', 'Live lending enabled', 'Protected by the server-side compliance gate.', false],
            ['savings_collection_enabled', '0', 'boolean', 'compliance', 'Savings collection enabled', 'Must remain disabled until savings collection is legally authorised.', false],
            ['complaints_sla_hours', '48', 'integer', 'compliance', 'Complaint acknowledgement SLA (hours)', 'Target acknowledgement time.', true],
            ['data_protection_contact', 'privacy@budgets.ng', 'string', 'compliance', 'Data protection contact', 'NDPA requests contact.', true],
            ['ai_agent_name', 'Sandra', 'string', 'ai', 'AI agent name', 'Displayed as the Budget S Bank financial guide.', true],
            ['ai_agent_avatar', '/brand/sandra-agent.jpg', 'string', 'ai', 'AI agent avatar', 'Portrait shown in the assistant interface.', true],
            ['ai_greeting_frequency', 'once_per_session', 'string', 'ai', 'Greeting frequency', 'once_per_session, once_per_day or every_open.', false],
            ['ai_provider', 'rules', 'string', 'ai', 'AI provider', 'rules or ollama. Ollama is self-hosted and optional.', false],
            ['ai_model', 'llama3.2:3b', 'string', 'ai', 'Self-hosted model', 'Model name served by Ollama.', false],
            ['ai_voice_enabled', '1', 'boolean', 'ai', 'Voice interface', 'Browser speech is used by default; no paid voice API.', true],
            ['simulation_banner', '1', 'boolean', 'compliance', 'Show simulation banner', 'Displays the regulatory simulation status.', true],
            ['terms_version', '1.0', 'string', 'legal', 'Terms version', 'Current published terms version.', true],
            ['privacy_version', '1.0', 'string', 'legal', 'Privacy version', 'Current published privacy version.', true],
        ];

        foreach ($settings as [$key, $value, $type, $group, $label, $description, $public]) {
            SystemSetting::updateOrCreate(['key' => $key], [
                'value' => $value,
                'type' => $type,
                'group_name' => $group,
                'label' => $label,
                'description' => $description,
                'is_public' => $public,
            ]);
        }
    }
}
