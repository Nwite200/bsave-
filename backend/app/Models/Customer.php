<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Customer extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'user_id', 'branch_id', 'reference', 'first_name', 'middle_name', 'last_name',
        'date_of_birth', 'gender', 'marital_status', 'phone', 'email', 'employment_type',
        'employer_name', 'job_title', 'employment_started_on', 'monthly_income',
        'other_monthly_income', 'business_name', 'business_registration_number',
        'business_sector', 'business_address', 'kyc_status', 'credit_score', 'onboarding_step',
        'next_of_kin_name', 'next_of_kin_phone', 'next_of_kin_relationship', 'notes',
        'is_blacklisted',
    ];

    protected $appends = ['full_name'];

    protected function casts(): array
    {
        return [
            'date_of_birth' => 'date',
            'employment_started_on' => 'date',
            'monthly_income' => 'decimal:2',
            'other_monthly_income' => 'decimal:2',
            'is_blacklisted' => 'boolean',
        ];
    }

    public function getFullNameAttribute(): string
    {
        return trim("{$this->first_name} {$this->middle_name} {$this->last_name}");
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function addresses()
    {
        return $this->hasMany(CustomerAddress::class);
    }

    public function primaryAddress()
    {
        return $this->hasOne(CustomerAddress::class)->where('is_primary', true);
    }

    public function documents()
    {
        return $this->hasMany(CustomerDocument::class);
    }

    public function consents()
    {
        return $this->hasMany(CustomerConsent::class);
    }

    public function kycRecord()
    {
        return $this->hasOne(CustomerKycRecord::class);
    }

    public function verifications()
    {
        return $this->hasMany(VerificationRequest::class);
    }

    public function businesses()
    {
        return $this->hasMany(Business::class);
    }

    public function guarantors()
    {
        return $this->hasMany(Guarantor::class);
    }

    public function applications()
    {
        return $this->hasMany(LoanApplication::class);
    }

    public function loans()
    {
        return $this->hasMany(Loan::class);
    }

    public function activeLoans()
    {
        return $this->loans()->whereIn('status', ['active', 'partially_repaid', 'overdue']);
    }

    public function payments()
    {
        return $this->hasMany(PaymentRecord::class);
    }

    public function savingsGoals()
    {
        return $this->hasMany(SavingsGoal::class);
    }

    public function sandboxAccount()
    {
        return $this->hasOne(SandboxAccount::class);
    }

    public function sandboxBeneficiaries()
    {
        return $this->hasMany(SandboxBeneficiary::class)->latest();
    }

    public function vipInvestments()
    {
        return $this->hasMany(VipInvestment::class)->latest();
    }

    public function alatPayWallet()
    {
        return $this->hasOne(AlatPayWallet::class);
    }

    public function alatPayCollections()
    {
        return $this->hasMany(AlatPayCollection::class)->latest('paid_at');
    }

    public function payoutRequests()
    {
        return $this->hasMany(PayoutRequest::class)->latest();
    }

    public function vipInvestmentPayouts()
    {
        return $this->hasManyThrough(
            VipInvestmentPayout::class,
            VipInvestment::class,
            'customer_id',
            'vip_investment_id',
        );
    }

    public function billPayments()
    {
        return $this->hasMany(BillPayment::class)->latest();
    }

    public function virtualCards()
    {
        return $this->hasMany(VirtualCard::class)->latest();
    }

    public function complaints()
    {
        return $this->hasMany(Complaint::class);
    }

    public static function nextReference(): string
    {
        return 'BSC-'.str_pad((string) (static::withTrashed()->count() + 1), 6, '0', STR_PAD_LEFT);
    }
}
