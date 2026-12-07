<?php

namespace App\Http\Controllers;

use App\Models\Complaint;
use App\Models\ContactMessage;
use App\Models\LoanProduct;
use App\Models\SystemSetting;
use App\Services\LoanCalculator;
use App\Services\RegulatoryGate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class PublicController extends Controller
{
    public function __construct(
        private readonly LoanCalculator $calculator,
        private readonly RegulatoryGate $gate,
    ) {}

    public function config(): JsonResponse
    {
        $settings = SystemSetting::publicPayload();

        return response()->json([
            'brand' => [
                'name' => $settings['brand_name'] ?? 'Budget S Bank',
                'legal_name' => $settings['legal_name'] ?? 'Budget Save International Limited',
                'tagline' => $settings['tagline'] ?? 'Plan boldly. Borrow responsibly. Grow steadily.',
                'logo_url' => $settings['logo_url'] ?? '/brand/budget-s-mark.svg',
                'support_email' => $settings['support_email'] ?? 'support@budgets.ng',
                'support_phone' => $settings['support_phone'] ?? '+234 800 000 0000',
                'address' => $settings['company_address'] ?? 'Lagos, Nigeria',
            ],
            'currency' => $settings['currency'] ?? 'NGN',
            'currency_symbol' => '₦',
            'regulatory' => [
                'status' => $this->gate->status(),
                'live_lending_enabled' => $this->gate->liveLendingEnabled(),
                'simulation_mode' => ! $this->gate->liveLendingEnabled(),
                'notice' => 'Budget S Bank is a trading name of Budget Save International Limited, a financial technology company. Neither is a licensed bank, microfinance bank or deposit-taking institution. Phase 1 operates as a simulation and application-processing environment.',
            ],
            'limits' => config('lending.limits'),
            'default_pricing' => config('lending.defaults'),
            'savings' => [
                'collection_enabled' => $this->gate->savingsCollectionEnabled(),
                'planner_only' => true,
            ],
            'ai' => [
                'provider' => config('lending.ai.provider'),
                'mode' => config('lending.ai.provider') === 'ollama' ? 'self_hosted_llm_with_rules_fallback' : 'rules_only',
            ],
        ]);
    }

    public function products(): JsonResponse
    {
        $products = LoanProduct::where('is_active', true)->orderBy('category')->orderBy('min_amount')->get();

        return response()->json(['data' => $products]);
    }

    public function quote(Request $request): JsonResponse
    {
        $data = $request->validate([
            'principal' => ['required', 'numeric', 'gt:0', 'max:'.config('lending.limits.max_principal')],
            'duration_months' => ['required', 'integer', 'min:1', 'max:'.config('lending.limits.max_months')],
            'loan_product_id' => ['nullable', 'integer', 'exists:loan_products,id'],
            'first_due_date' => ['nullable', 'date', 'after:today'],
        ]);

        $pricing = config('lending.defaults');
        if (! empty($data['loan_product_id'])) {
            $product = LoanProduct::where('is_active', true)->findOrFail($data['loan_product_id']);
            $pricing = array_merge($product->pricing(), [
                'deposit_withheld_from_principal' => SystemSetting::get('deposit_withheld_from_principal', true),
            ]);
        }

        try {
            $quote = $this->calculator->quote($data['principal'], $data['duration_months'], $pricing, $data['first_due_date'] ?? null);
        } catch (InvalidArgumentException $e) {
            throw \Illuminate\Validation\ValidationException::withMessages(['principal' => $e->getMessage()]);
        }

        return response()->json(['data' => $quote]);
    }

    public function contact(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'subject' => ['required', 'string', 'max:160'],
            'message' => ['required', 'string', 'min:10', 'max:4000'],
        ]);

        $message = ContactMessage::create($data);

        return response()->json([
            'message' => 'Thank you. Your message has been received by the support team.',
            'reference' => 'MSG-'.str_pad((string) $message->id, 6, '0', STR_PAD_LEFT),
        ], 201);
    }

    public function complaint(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'category' => ['required', 'string', 'max:60'],
            'subject' => ['required', 'string', 'max:160'],
            'description' => ['required', 'string', 'min:20', 'max:5000'],
        ]);

        $complaint = DB::transaction(function () use ($data, $request) {
            return Complaint::create(array_merge($data, [
                'reference' => Complaint::nextReference(),
                'customer_id' => $request->user()?->customer?->id,
                'status' => 'open',
            ]));
        });

        return response()->json([
            'message' => 'Your complaint has been logged. We will acknowledge it within the published service standard.',
            'reference' => $complaint->reference,
        ], 201);
    }

    public function faqs(): JsonResponse
    {
        return response()->json(['data' => [
            ['category' => 'Loans', 'question' => 'How is the cost of my loan calculated?', 'answer' => 'Interest is 6% per month simple interest on the principal. A one-off 5% insurance charge and a 5% annual charge prorated by months are added. A refundable 10% security deposit is held separately and is not income.'],
            ['category' => 'Loans', 'question' => 'Is the security deposit part of my loan interest?', 'answer' => 'No. It is refundable and tracked separately. It is not recognised as revenue and does not reduce the interest charged.'],
            ['category' => 'Eligibility', 'question' => 'Who can apply?', 'answer' => 'Nigerian residents aged 18 or above with a verifiable phone number, valid identity document, and a source of income. Business loans also require basic business information.'],
            ['category' => 'KYC', 'question' => 'Why do you ask for identity documents?', 'answer' => 'Identity and address verification protect you and the business from fraud. Documents are stored privately and access is restricted. We only use authorised verification providers where the business holds the required eligibility.'],
            ['category' => 'Repayments', 'question' => 'Can I repay early?', 'answer' => 'Yes. An early settlement quote is available in your portal. Unearned future interest and charges may be rebated according to the terms in your agreement.'],
            ['category' => 'Savings', 'question' => 'Does Budget S Bank accept savings deposits?', 'answer' => 'Not in Phase 1. The Savings & Goals module is a planning tool. It does not accept, hold or invest customer deposits.'],
            ['category' => 'Regulation', 'question' => 'Is Budget S Bank a licensed bank?', 'answer' => 'No. Budget S Bank is not a licensed bank, microfinance bank or deposit-taking institution. Live lending is disabled until the required regulatory approvals and authorised partnerships are in place.'],
        ]]);
    }

    public function stats(): JsonResponse
    {
        return response()->json([
            'data' => [
                'loan_products' => LoanProduct::where('is_active', true)->count(),
                'operating_since' => '2026',
                'support_hours' => 'Mon–Sat, 8:00–18:00 WAT',
                'calculation_method' => 'Simple interest, fixed monthly instalments',
            ],
        ]);
    }
}
