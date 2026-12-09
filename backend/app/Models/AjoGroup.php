<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AjoGroup extends Model
{
    protected $fillable = ['reference','creator_id','name','contribution_amount','frequency','member_limit','start_date','status','payout_order','schedule','approved_by','approved_at','rejection_reason','metadata'];

    protected function casts(): array
    {
        return ['start_date' => 'date', 'approved_at' => 'datetime', 'contribution_amount' => 'decimal:2', 'payout_order' => 'array', 'schedule' => 'array', 'metadata' => 'array'];
    }

    public function creator() { return $this->belongsTo(Customer::class, 'creator_id'); }
    public function members() { return $this->hasMany(AjoMember::class, 'group_id')->orderBy('position'); }
}
