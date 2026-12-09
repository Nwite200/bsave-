<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AjoMember extends Model
{
    protected $fillable = ['group_id','name','phone','email','position','is_creator','status'];

    protected function casts(): array { return ['is_creator' => 'boolean']; }

    public function group() { return $this->belongsTo(AjoGroup::class, 'group_id'); }
}
