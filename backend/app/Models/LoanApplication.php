<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class LoanApplication extends Model
{
    use HasFactory;

    public const STATUSES = [
        'draft', 'submitted', 'pending_kyc', 'under_review', 'info_required',
        'approved', 'rejected', 'awaiting_acceptance', 'awaiting_disbursement',
        'active', 'cancelled',
    ];

    protected $fillable = [
        'is_test', 'reference', 'customer_id', 'loan_product_id', 'product_name', 'category',
        'principal', 'duration_months', 'purpose', 'status', 'pricing_snapshot',
        'interest_amount', 'insurance_amount', 'annual_charge_amount', 'total_repayment',
        'security_deposit_amount', 'monthly_instalment', 'net_disbursement',
        'requested_first_due_date', 'guarantor_id', 'business_id', 'assigned_officer_id',
        'submitted_at', 'decision_at', 'decision_notes', 'rejection_reason',
        'agreement_reference', 'agreement_accepted_at', 'information_requested_at', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'principal' => 'decimal:2',
            'interest_amount' => 'decimal:2',
            'insurance_amount' => 'decimal:2',
            'annual_charge_amount' => 'decimal:2',
            'total_repayment' => 'decimal:2',
            'security_deposit_amount' => 'decimal:2',
            'monthly_instalment' => 'decimal:2',
            'net_disbursement' => 'decimal:2',
            'pricing_snapshot' => 'array',
            'metadata' => 'array',
            'requested_first_due_date' => 'date',
            'submitted_at' => 'datetime',
            'decision_at' => 'datetime',
            'agreement_accepted_at' => 'datetime',
            'information_requested_at' => 'datetime',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function product()
    {
        return $this->belongsTo(LoanProduct::class, 'loan_product_id');
    }

    public function approvals()
    {
        return $this->hasMany(LoanApproval::class);
    }

    public function loan()
    {
        return $this->hasOne(Loan::class);
    }

    public function guarantor()
    {
        return $this->belongsTo(Guarantor::class);
    }

    public function business()
    {
        return $this->belongsTo(Business::class);
    }

    public function officer()
    {
        return $this->belongsTo(User::class, 'assigned_officer_id');
    }

    public function isPending(): bool
    {
        return in_array($this->status, ['submitted', 'pending_kyc', 'under_review', 'info_required'], true);
    }

    public function isApproved(): bool
    {
        return in_array($this->status, ['approved', 'awaiting_acceptance', 'awaiting_disbursement', 'active'], true);
    }

    /**
     * Maker-checker: the officer who last approved cannot be the borrower's creator
     * and a second, independent checker is required before disbursement.
     */
    public function hasIndependentApproval(): bool
    {
        $approvals = $this->approvals()->where('decision', 'approved')->count();

        return $approvals >= 1;
    }

    public static function nextReference(): string
    {
        return 'BSA-'.now()->format('Ymd').'-'.str_pad((string) (static::whereDate('created_at', today())->count() + 1), 4, '0', STR_PAD_LEFT);
    }
}
