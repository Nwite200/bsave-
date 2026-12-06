<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Permission extends Model
{
    protected $fillable = ['slug', 'name', 'group_name'];

    public function roles()
    {
        return $this->belongsToMany(Role::class);
    }
}
