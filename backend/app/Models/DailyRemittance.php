<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DailyRemittance extends Model
{
    protected $fillable = ['reference','officer_id','business_date','declared_amount','verified_amount','difference','status','cashier_id','notes','submitted_at','verified_at'];
    protected function casts(): array { return ['business_date'=>'date','declared_amount'=>'decimal:2','verified_amount'=>'decimal:2','difference'=>'decimal:2','submitted_at'=>'datetime','verified_at'=>'datetime']; }
    public function officer() { return $this->belongsTo(User::class, 'officer_id'); }
}
