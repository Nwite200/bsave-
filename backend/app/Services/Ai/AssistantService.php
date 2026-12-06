<?php

namespace App\Services\Ai;

use App\Models\AiActionLog;
use App\Models\AiConversation;
use App\Models\AiMessage;
use App\Models\Customer;
use App\Models\Loan;
use App\Models\LoanApplication;
use App\Models\LoanSchedule;
use App\Models\PaymentRecord;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\LoanCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class AssistantService
{
    public function __construct(private readonly LoanCalculator $calculator) {}

    public function chat(?User $user, string $message, ?string $sessionToken = null, ?string $mode = null): array
    {
        $mode = $mode ?: ($user?->isCustomer() ? 'customer' : ($user?->canAccessAdmin() ? 'admin' : 'public'));
        $conversation = $this->conversation($user, $sessionToken, $mode);
        $conversation->messages()->create(['role' => 'user', 'content' => $message]);

        $intent = $this->intent($message, $mode);
        $reply = $this->resolve($intent, $message, $user, $mode, $conversation);

        if ($reply === null) {
            $reply = $this->generalReply($message);
        }

        $conversation->messages()->create([
            'role' => 'assistant',
            'intent' => $intent,
            'content' => $reply['content'],
            'metadata' => $reply['data'] ?? null,
        ]);

        return [
            'session_token' => $conversation->session_token,
            'conversation_id' => $conversation->id,
            'intent' => $intent,
            'mode' => $reply['mode'] ?? 'rules',
            'message' => $reply['content'],
            'data' => $reply['data'] ?? null,
            'suggestions' => $reply['suggestions'] ?? $this->suggestions($mode),
            'disclaimer' => 'I can retrieve authorised records and prepare actions, but I cannot approve, disburse, transfer funds, deduct deposits or change permissions. Those require an authorised human.',
        ];
    }

    private function conversation(?User $user, ?string $token, string $mode): AiConversation
    {
        if ($token) {
            $conversation = AiConversation::where('session_token', $token)->first();
            if ($conversation && ($conversation->user_id === null || $conversation->user_id === $user?->id)) {
                return $conversation;
            }
        }

        return AiConversation::create([
            'user_id' => $user?->id,
            'session_token' => Str::random(64),
            'mode' => $mode,
            'title' => Str::limit('Conversation', 50),
        ]);
    }

    private function intent(string $message, string $mode): string
    {
        $text = Str::lower($message);

        if (preg_match('/\b(approve|disburse|transfer|deduct|refund|write off|change (my )?permission)\b/', $text)) {
            return 'sensitive_action';
        }
        if (preg_match('/(calculate|calculator|how much).*(₦|naira|loan|\d{4,})/', $text) || preg_match('/\d{4,}.*(month|months)/', $text)) {
            return 'calculate';
        }
        if ($mode === 'admin') {
            if (preg_match('/today.*(application|loan)/', $text)) {
                return 'admin_today_applications';
            }
            if (preg_match('/(pending|new).*(application|kyc)/', $text) || preg_match('/awaiting.*(kyc|verification)/', $text)) {
                return 'admin_pending';
            }
            if (preg_match('/(outstanding|portfolio|book)/', $text)) {
                return 'admin_outstanding';
            }
            if (preg_match('/(overdue|missed|default|late)/', $text)) {
                return 'admin_overdue';
            }
            if (preg_match('/(due|repayment).*(seven|7|week|tomorrow)/', $text) || preg_match('/next repayment/', $text)) {
                return 'admin_upcoming';
            }
            if (preg_match('/(collection|collections).*(report|summary|performance)/', $text) || preg_match('/(report).*(collection)/', $text)) {
                return 'admin_collections';
            }
            if (preg_match('/(performance|monthly|summary|revenue|profit)/', $text)) {
                return 'admin_performance';
            }
            if (preg_match('/(reminder|remind)/', $text)) {
                return 'admin_reminders';
            }
            if (preg_match('/(find|search|look up|show).*(customer|borrower)/', $text)) {
                return 'admin_search';
            }
        }
        if (preg_match('/(outstanding|balance|owe)/', $text)) {
            return 'customer_outstanding';
        }
        if (preg_match('/(next|when).*(repay|payment|due)/', $text) || preg_match('/repayment schedule/', $text)) {
            return 'customer_schedule';
        }
        if (preg_match('/(status|application)/', $text)) {
            return 'customer_status';
        }
        if (preg_match('/(document|kyc|identity|verification|nin|bvn)/', $text)) {
            return 'kyc';
        }
        if (preg_match('/(apply|application|eligib)/', $text)) {
            return 'apply';
        }
        if (preg_match('/(saving|goal|property|land|rent)/', $text)) {
            return 'savings';
        }
        if (preg_match('/(support|contact|human|agent|complain)/', $text)) {
            return 'support';
        }
        if (preg_match('/(hello|hi|good (morning|afternoon|evening)|hey)\b/', $text)) {
            return 'greeting';
        }

        return 'general';
    }

    private function resolve(string $intent, string $message, ?User $user, string $mode, AiConversation $conversation): ?array
    {
        return match ($intent) {
            'sensitive_action' => [
                'content' => 'I cannot authorise that action. Approvals, disbursements, transfers, deposit deductions, refunds and permission changes require an authorised human using the controlled workflow. I can show you the relevant record or prepare a summary for review.',
                'suggestions' => ['Show pending applications', 'Show overdue loans'],
            ],
            'calculate' => $this->calculateReply($message),
            'admin_today_applications' => $this->adminToday($user),
            'admin_pending' => $this->adminPending($user),
            'admin_outstanding' => $this->adminOutstanding($user),
            'admin_overdue' => $this->adminOverdue($user),
            'admin_upcoming' => $this->adminUpcoming($user),
            'admin_collections' => $this->adminCollections($user),
            'admin_performance' => $this->adminPerformance($user),
            'admin_reminders' => $this->adminReminders($user),
            'admin_search' => $this->adminSearch($user, $message),
            'customer_outstanding' => $this->customerOutstanding($user),
            'customer_schedule' => $this->customerSchedule($user),
            'customer_status' => $this->customerStatus($user),
            'kyc' => $this->kycReply($user),
            'apply' => $this->applyReply($user),
            'savings' => $this->savingsReply($user),
            'support' => $this->supportReply(),
            'greeting' => [
                'content' => 'Hello. I am the Budget S assistant. I can help with loan calculations, your account records, KYC requirements and operational reports. What would you like to check?',
            ],
            default => $this->llmReply($message, $mode),
        };
    }

    private function calculateReply(string $message): array
    {
        preg_match_all('/\d[\d,\.]*/', $message, $matches);
        $numbers = collect($matches[0])->map(fn ($n) => (float) str_replace(',', '', $n))->filter(fn ($n) => $n > 0)->values();
        $amount = $numbers->first(fn ($n) => $n >= 1000) ?? 100000;
        $months = (int) ($numbers->first(fn ($n) => $n >= 1 && $n <= 60 && $n != $amount) ?? 6);
        if ($months < 1) {
            $months = 6;
        }

        try {
            $quote = $this->calculator->quote((string) $amount, $months);
        } catch (\Throwable $e) {
            return ['content' => 'I could not calculate that. Provide a principal between ₦10,000 and ₦50,000,000 and a duration up to 60 months.', 'mode' => 'rules'];
        }

        return [
            'mode' => 'rules',
            'content' => sprintf(
                'For a ₦%s loan over %d months: interest ₦%s, insurance ₦%s, prorated annual charge ₦%s, total repayment ₦%s. The refundable security deposit is ₦%s and is held separately. The monthly instalment is about ₦%s (final instalment ₦%s).',
                number_format((float) $amount, 2), $months,
                number_format((float) $quote['interest_amount'], 2),
                number_format((float) $quote['insurance_amount'], 2),
                number_format((float) $quote['annual_charge_amount'], 2),
                number_format((float) $quote['total_repayment'], 2),
                number_format((float) $quote['security_deposit_amount'], 2),
                number_format((float) $quote['monthly_instalment'], 2),
                number_format((float) $quote['final_instalment'], 2)
            ),
            'data' => $quote,
            'suggestions' => ['Apply for a loan', 'What documents do I need?'],
        ];
    }

    private function adminToday(?User $user): array
    {
        if (! $this->allowed($user, 'applications.view')) {
            return $this->forbidden();
        }
        $applications = LoanApplication::with('customer:id,reference,first_name,last_name')->whereDate('created_at', today())->latest()->get();

        return [
            'mode' => 'rules',
            'content' => $applications->isEmpty()
                ? 'There are no loan applications recorded today.'
                : 'There are '.$applications->count().' applications today, totalling ₦'.number_format((float) $applications->sum('principal'), 2).'. '.$applications->take(5)->map(fn ($a) => $a->reference.' — '.$a->customer?->first_name.' '.$a->customer?->last_name.' (₦'.number_format((float) $a->principal, 2).', '.$a->status.')')->implode('; ').'.',
            'data' => $applications->take(10),
            'suggestions' => ["Show this month's collection report", 'Which customers are overdue?'],
        ];
    }

    private function adminPending(?User $user): array
    {
        if (! $this->allowed($user, 'kyc.view') && ! $this->allowed($user, 'applications.view')) {
            return $this->forbidden();
        }
        $applications = LoanApplication::whereIn('status', ['submitted', 'pending_kyc', 'under_review', 'info_required'])->count();
        $kyc = Customer::where('kyc_status', 'pending')->count();
        $list = Customer::where('kyc_status', 'pending')->latest()->limit(5)->get(['reference', 'first_name', 'last_name', 'created_at']);

        return [
            'mode' => 'rules',
            'content' => "There are {$applications} applications awaiting review and {$kyc} customers awaiting KYC verification.".($list->isEmpty() ? '' : ' Pending KYC: '.$list->map(fn ($c) => $c->reference.' '.$c->first_name.' '.$c->last_name)->implode(', ').'.'),
            'data' => ['pending_applications' => $applications, 'pending_kyc' => $kyc, 'customers' => $list],
            'suggestions' => ['Show overdue loans', "Show today's applications"],
        ];
    }

    private function adminOutstanding(?User $user): array
    {
        if (! $this->allowed($user, 'loans.view')) {
            return $this->forbidden();
        }
        $active = Loan::whereIn('status', Loan::ACTIVE_STATUSES);
        $total = (clone $active)->sum('outstanding_balance');
        $count = (clone $active)->count();
        $overdue = (clone $active)->where('status', 'overdue')->sum('outstanding_balance');

        return [
            'mode' => 'rules',
            'content' => "Total outstanding across {$count} active loans is ₦".number_format((float) $total, 2).'. Of that, ₦'.number_format((float) $overdue, 2).' is on overdue loans. Figures come from posted database records and include simulation loans where present.',
            'data' => ['active_loans' => $count, 'outstanding' => (float) $total, 'overdue_outstanding' => (float) $overdue],
        ];
    }

    private function adminOverdue(?User $user): array
    {
        if (! $this->allowed($user, 'collections.view') && ! $this->allowed($user, 'loans.view')) {
            return $this->forbidden();
        }
        $schedules = LoanSchedule::with(['loan.customer:id,reference,first_name,last_name,phone'])
            ->where('status', 'overdue')->orderBy('due_date')->limit(10)->get();

        return [
            'mode' => 'rules',
            'content' => $schedules->isEmpty()
                ? 'There are no overdue instalments in the records.'
                : 'There are '.LoanSchedule::where('status', 'overdue')->count().' overdue instalments. '.$schedules->map(fn ($s) => $s->loan?->reference.' — '.$s->loan?->customer?->first_name.' '.$s->loan?->customer?->last_name.' (₦'.number_format((float) $s->total_due, 2).', due '.$s->due_date->toDateString().')')->implode('; ').'.',
            'data' => $schedules,
            'suggestions' => ['Prepare reminders for overdue borrowers', 'Generate collections report'],
        ];
    }

    private function adminUpcoming(?User $user): array
    {
        if (! $this->allowed($user, 'collections.view')) {
            return $this->forbidden();
        }
        $schedules = LoanSchedule::with(['loan.customer:id,reference,first_name,last_name'])->whereIn('status', ['pending', 'partial'])
            ->whereBetween('due_date', [today(), today()->addDays(7)])->orderBy('due_date')->limit(10)->get();

        return [
            'mode' => 'rules',
            'content' => $schedules->isEmpty()
                ? 'No repayments are due in the next seven days.'
                : $schedules->count().' repayments are due in the next seven days. '.$schedules->map(fn ($s) => $s->loan?->customer?->first_name.' '.$s->loan?->customer?->last_name.' (₦'.number_format((float) $s->total_due, 2).', '.$s->due_date->toDateString().')')->implode('; ').'.',
            'data' => $schedules,
            'suggestions' => ['Prepare reminders for these borrowers'],
        ];
    }

    private function adminCollections(?User $user): array
    {
        if (! $this->allowed($user, 'reports.view')) {
            return $this->forbidden();
        }
        $schedules = LoanSchedule::whereBetween('due_date', [now()->startOfMonth(), now()->endOfMonth()])->get();
        $due = (float) $schedules->sum('total_due');
        $collected = (float) $schedules->sum('amount_paid');

        return [
            'mode' => 'rules',
            'content' => 'This month: ₦'.number_format($due, 2).' due, ₦'.number_format($collected, 2).' collected, giving a collection rate of '.($due > 0 ? round(($collected / $due) * 100, 1) : 0).'%. Export the full collections report from Reports.',
            'data' => ['due' => $due, 'collected' => $collected, 'rate' => $due > 0 ? round(($collected / $due) * 100, 1) : 0],
            'suggestions' => ['Show overdue loans', "Show today's applications"],
        ];
    }

    private function adminPerformance(?User $user): array
    {
        if (! $this->allowed($user, 'reports.view')) {
            return $this->forbidden();
        }
        $payments = PaymentRecord::where('status', 'confirmed')->whereMonth('paid_at', now()->month)->whereYear('paid_at', now()->year)->sum('amount');
        $disbursed = Loan::whereMonth('disbursed_at', now()->month)->whereYear('disbursed_at', now()->year)->sum('amount_disbursed');
        $apps = LoanApplication::whereMonth('created_at', now()->month)->count();

        return [
            'mode' => 'rules',
            'content' => 'This month there are '.$apps.' applications, ₦'.number_format((float) $disbursed, 2).' disbursed and ₦'.number_format((float) $payments, 2).' in confirmed repayments. Simulation loans are included; live disbursement remains '.((app(\App\Services\RegulatoryGate::class)->liveLendingEnabled()) ? 'enabled' : 'disabled').'.',
            'data' => ['applications' => $apps, 'disbursed' => (float) $disbursed, 'repayments' => (float) $payments],
        ];
    }

    private function adminReminders(?User $user): array
    {
        if (! $this->allowed($user, 'collections.view')) {
            return $this->forbidden();
        }
        $schedules = LoanSchedule::with(['loan.customer:id,reference,first_name,last_name'])->whereIn('status', ['pending', 'partial', 'overdue'])
            ->whereDate('due_date', today()->addDay())->get();

        AiActionLog::create([
            'user_id' => $user?->id,
            'action' => 'prepare_reminders',
            'payload' => ['count' => $schedules->count(), 'date' => today()->addDay()->toDateString()],
            'status' => 'proposed',
        ]);

        return [
            'mode' => 'rules',
            'content' => 'Prepared, not sent: '.$schedules->count().' reminders are due tomorrow. '.$schedules->map(fn ($s) => $s->loan?->customer?->first_name.' — ₦'.number_format((float) $s->total_due, 2))->take(8)->implode('; ').'. A staff member must confirm sending in Notifications. The AI cannot send messages automatically.',
            'data' => $schedules,
            'suggestions' => ['Open reminder queue'],
        ];
    }

    private function adminSearch(?User $user, string $message): array
    {
        if (! $this->allowed($user, 'customers.view')) {
            return $this->forbidden();
        }
        $term = trim(preg_replace('/.*(?:find|search|look up|show)\s+(?:customer|borrower)?\s*/i', '', $message));
        if (strlen($term) < 2) {
            return ['content' => 'Give me a customer name, reference or phone number to search.', 'mode' => 'rules'];
        }

        $customers = Customer::where('first_name', 'ilike', "%{$term}%")->orWhere('last_name', 'ilike', "%{$term}%")
            ->orWhere('reference', 'ilike', "%{$term}%")->orWhere('phone', 'ilike', "%{$term}%")->limit(5)
            ->get(['reference', 'first_name', 'last_name', 'kyc_status', 'phone']);

        return [
            'mode' => 'rules',
            'content' => $customers->isEmpty() ? 'No matching customers were found.' : 'Found '.$customers->count().' matching customer records. Open the Customers page for full, permission-controlled details.',
            'data' => $customers->map(fn ($c) => [
                'reference' => $c->reference,
                'name' => $c->first_name.' '.$c->last_name,
                'kyc_status' => $c->kyc_status,
                'phone_masked' => app(\App\Services\CommunicationService::class)->mask($c->phone),
            ]),
        ];
    }

    private function customerOutstanding(?User $user): array
    {
        if (! $user?->customer) {
            return ['content' => 'Sign in to check your own outstanding balance. I cannot show another customer’s records.', 'suggestions' => ['Sign in', 'Calculate a loan']];
        }
        $loan = $user->customer->activeLoans()->latest()->first();

        return [
            'mode' => 'rules',
            'content' => $loan
                ? "Your loan {$loan->reference} has an outstanding balance of ₦".number_format((float) $loan->outstanding_balance, 2).' with '.$loan->schedules()->whereIn('status', ['pending', 'partial', 'overdue'])->count().' instalments remaining.'
                : 'You have no active loan on record.',
            'data' => $loan?->only(['reference', 'outstanding_balance', 'status']),
        ];
    }

    private function customerSchedule(?User $user): array
    {
        if (! $user?->customer) {
            return ['content' => 'Sign in to view your repayment schedule. I only show records for the authenticated customer.'];
        }
        $loan = $user->customer->activeLoans()->latest()->first();
        if (! $loan) {
            return ['content' => 'You have no active loan, so there is no repayment due.'];
        }
        $next = $loan->schedules()->whereIn('status', ['pending', 'partial', 'overdue'])->orderBy('due_date')->first();

        return [
            'mode' => 'rules',
            'content' => $next
                ? "Your next repayment is ₦".number_format((float) bcsub((string) $next->total_due, (string) $next->amount_paid, 2), 2)." due on {$next->due_date->toFormattedDateString()} for loan {$loan->reference}."
                : 'All scheduled instalments on your active loan are settled.',
            'data' => $next,
        ];
    }

    private function customerStatus(?User $user): array
    {
        if (! $user?->customer) {
            return ['content' => 'Sign in to check your application status.'];
        }
        $application = $user->customer->applications()->latest()->first();

        return [
            'mode' => 'rules',
            'content' => $application
                ? "Your latest application {$application->reference} is currently {$application->status}. ".($application->status === 'pending_kyc' ? 'Complete KYC to progress it.' : '')
                : 'You have not submitted a loan application yet.',
            'data' => $application?->only(['reference', 'status', 'principal', 'total_repayment']),
        ];
    }

    private function kycReply(?User $user): array
    {
        $status = $user?->customer?->kyc_status;

        return [
            'mode' => 'rules',
            'content' => 'KYC requires a government-issued ID, proof of address and a clear selfie. Identity numbers are never displayed in full, and provider checks stay in “awaiting provider” status until an authorised integration is active.'
                .($status ? " Your current KYC status is {$status}." : ''),
            'suggestions' => $user?->customer ? ['Open KYC centre', 'What documents are accepted?'] : ['Create an account', 'Contact support'],
        ];
    }

    private function applyReply(?User $user): array
    {
        return [
            'mode' => 'rules',
            'content' => 'To apply, create or sign in to your account, complete your profile and KYC, then choose a loan product and amount. Applications are reviewed by a credit officer and require independent approval. Live disbursement is disabled until regulatory authorisation is in place.',
            'suggestions' => ['Calculate a loan', 'What documents do I need?'],
        ];
    }

    private function savingsReply(?User $user): array
    {
        return [
            'mode' => 'rules',
            'content' => 'Budget S Savings & Goals is a planning tool for property, rent, education, business and emergency targets. You can create goals, set daily, weekly or monthly contributions and track planned progress. It does not accept or hold deposits in Phase 1.',
            'suggestions' => $user?->customer ? ['Open Savings & Goals', 'Create a property goal'] : ['Create an account', 'Learn about Budget S'],
        ];
    }

    private function supportReply(): array
    {
        return [
            'mode' => 'rules',
            'content' => 'You can reach the support team through the Contact page or log a complaint in your portal. Complaints are recorded with a reference and tracked to resolution. For complex or vulnerable situations, a human agent will take over.',
            'suggestions' => ['Open support', 'Log a complaint'],
        ];
    }

    private function llmReply(string $message, string $mode): ?array
    {
        if (config('lending.ai.provider') !== 'ollama') {
            return [
                'mode' => 'rules',
                'content' => 'I can help with loan calculations, eligibility, KYC, repayments, savings goals and authorised operational reports. Try asking “calculate ₦100,000 for 6 months” or “which customers are overdue?”',
            ];
        }

        $faqs = [
            'Budget S is not a licensed bank or deposit-taking institution.',
            'Interest is 6% per month simple interest; insurance is 5% once; annual charge is 5% prorated; refundable security deposit is 10% of principal.',
            'KYC requires government ID, proof of address and selfie.',
            'Savings & Goals is a planner only and does not collect deposits.',
            'Live disbursement is disabled until regulatory authorisation.',
        ];

        try {
            $response = Http::timeout(config('lending.ai.timeout'))
                ->post(rtrim(config('lending.ai.ollama_url'), '/').'/api/chat', [
                    'model' => config('lending.ai.ollama_model'),
                    'stream' => false,
                    'messages' => [
                        ['role' => 'system', 'content' => 'You are the Budget S assistant. Answer briefly and accurately using only the provided facts. Never invent balances, approvals or customer data. Never claim regulatory approval. Never execute transactions. Mode: '.$mode.'. Facts: '.implode(' ', $faqs)],
                        ['role' => 'user', 'content' => Str::limit($message, 1000)],
                    ],
                ]);

            if ($response->successful() && $response->json('message.content')) {
                return ['mode' => 'self_hosted_llm', 'content' => trim($response->json('message.content'))];
            }
        } catch (\Throwable $e) {
            report($e);
        }

        return [
            'mode' => 'rules_fallback',
            'content' => 'The self-hosted language model is currently unavailable, so I am using the deterministic assistant. I can still calculate loans, explain requirements and retrieve authorised records.',
        ];
    }

    private function allowed(?User $user, string $permission): bool
    {
        return $user?->hasPermission($permission) ?? false;
    }

    private function forbidden(): array
    {
        return ['mode' => 'rules', 'content' => 'Your role does not include access to that operational record.'];
    }

    private function generalReply(string $message): array
    {
        return [
            'mode' => 'rules',
            'content' => 'I did not quite catch the operational request. I can calculate repayments, explain eligibility and KYC, check your own loan status, or — for authorised staff — summarise applications, overdue accounts and collections.',
            'suggestions' => ['Calculate ₦100,000 for 6 months', 'What documents do I need?', 'Show overdue loans'],
        ];
    }

    private function suggestions(string $mode): array
    {
        return $mode === 'admin'
            ? ["Show today's applications", 'How much is outstanding?', 'Which customers are overdue?', "Generate this month's collection report"]
            : ['Calculate ₦100,000 for 6 months', 'What documents do I need?', 'How do I apply?', 'Contact support'];
    }
}
