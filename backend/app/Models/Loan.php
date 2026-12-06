<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Loan extends Model
{
    use HasFactory;

    public const ACTIVE_STATUSES = ['active', 'partially_repaid', 'overdue'];

    protected $fillable = [
        'is_test', 'environment', 'reference', 'loan_application_id', 'customer_id', 'loan_product_id', 'principal',
        'pricing_snapshot', 'interest_amount', 'insurance_amount', 'annual_charge_amount',
        'total_repayment', 'security_deposit_amount', 'monthly_instalment', 'amount_disbursed',
        'total_paid', 'outstanding_balance', 'status', 'approved_by', 'disbursed_by',
        'disbursement_reference', 'disbursed_at', 'first_due_date', 'maturity_date',
        'closed_at', 'written_off_at',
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
            'amount_disbursed' => 'decimal:2',
            'total_paid' => 'decimal:2',
            'outstanding_balance' => 'decimal:2',
            'pricing_snapshot' => 'array',
            'disbursed_at' => 'datetime',
            'first_due_date' => 'date',
            'maturity_date' => 'date',
            'closed_at' => 'datetime',
            'written_off_at' => 'datetime',
        ];
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function application()
    {
        return $this->belongsTo(LoanApplication::class, 'loan_application_id');
    }

    public function product()
    {
        return $this->belongsTo(LoanProduct::class, 'loan_product_id');
    }

    public function schedules()
    {
        return $this->hasMany(LoanSchedule::class)->orderBy('installment_no');
    }

    public function payments()
    {
        return $this->hasMany(PaymentRecord::class);
    }

    public function transactions()
    {
        return $this->hasMany(LoanTransaction::class);
    }

    public function securityDeposit()
    {
        return $this->hasOne(SecurityDeposit::class);
    }

    public function insurance()
    {
        return $this->hasOne(InsuranceRecord::class);
    }

    public function approver()
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function disburser()
    {
        return $this->belongsTo(User::class, 'disbursed_by');
    }

    public function nextDueSchedule()
    {
        return $this->schedules()->whereIn('status', ['pending', 'partial'])->orderBy('due_date')->first();
    }

    public function scopeActive($query)
    {
        return $query->whereIn('status', self::ACTIVE_STATUSES);
    }

    public function isActive(): bool
    {
        return in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public static function nextReference(): string
    {
        return 'BSL-'.now()->format('Y').'-'.str_pad((string) (static::whereYear('created_at', now()->year)->count() + 1), 6, '0', STR_PAD_LEFT);
    }
}
