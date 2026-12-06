<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\LoanProduct;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AdminProductController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        return response()->json([
            'data' => LoanProduct::withCount(['applications'])->orderBy('category')->get(),
            'compliance_note' => 'Pricing changes apply to future applications only. Historical applications and loans retain their immutable pricing snapshot. All pricing requires legal and consumer-protection review before commercial activation.',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['slug'] = $this->uniqueSlug($data['name']);
        $data['metadata'] = ['pricing_review_status' => 'pending_legal_review'];

        $product = LoanProduct::create($data);
        $this->audit->record('product.created', "Loan product {$product->name} created", $product, [], $data);

        return response()->json(['message' => 'Product created. Pricing remains subject to legal review.', 'data' => $product], 201);
    }

    public function update(Request $request, LoanProduct $product): JsonResponse
    {
        $data = $this->validated($request, $product);
        $old = $product->only(array_keys($data));
        $data['metadata'] = array_merge($product->metadata ?? [], ['pricing_review_status' => 'pending_legal_review']);
        $product->update($data);
        $this->audit->record('product.updated', "Loan product {$product->name} updated", $product, $old, $data);

        return response()->json(['message' => 'Product updated. Existing loan snapshots are unaffected.', 'data' => $product->fresh()]);
    }

    public function toggle(LoanProduct $product): JsonResponse
    {
        $product->update(['is_active' => ! $product->is_active]);
        $this->audit->record('product.toggled', "Loan product {$product->name} ".($product->is_active ? 'activated' : 'deactivated'), $product);

        return response()->json(['message' => 'Product status updated.', 'data' => $product->fresh()]);
    }

    private function validated(Request $request, ?LoanProduct $product = null): array
    {
        $id = $product?->id;

        return $request->validate([
            'name' => ['required', 'string', 'max:120', Rule::unique('loan_products', 'name')->ignore($id)],
            'category' => ['required', 'in:personal,business'],
            'description' => ['nullable', 'string', 'max:2000'],
            'min_amount' => ['required', 'numeric', 'min:1000', 'max:50000000'],
            'max_amount' => ['required', 'numeric', 'gte:min_amount', 'max:50000000'],
            'min_duration_months' => ['required', 'integer', 'min:1', 'max:60'],
            'max_duration_months' => ['required', 'integer', 'gte:min_duration_months', 'max:60'],
            'monthly_interest_rate' => ['required', 'numeric', 'min:0', 'max:0.10'],
            'insurance_rate' => ['required', 'numeric', 'min:0', 'max:0.10'],
            'annual_charge_rate' => ['required', 'numeric', 'min:0', 'max:0.10'],
            'security_deposit_rate' => ['required', 'numeric', 'min:0', 'max:0.30'],
            'repayment_frequency' => ['required', 'in:monthly'],
            'requires_guarantor' => ['boolean'],
            'is_active' => ['boolean'],
            'effective_from' => ['nullable', 'date'],
        ]);
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        $slug = $base;
        $i = 2;
        while (LoanProduct::where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }
}
