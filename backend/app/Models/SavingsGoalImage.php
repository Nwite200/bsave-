<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SavingsGoalImage extends Model
{
    protected $fillable = [
        'savings_goal_id', 'path', 'original_name', 'mime_type', 'size', 'caption', 'sort_order',
    ];

    protected $hidden = ['path'];

    protected function casts(): array
    {
        return ['size' => 'integer', 'sort_order' => 'integer'];
    }

    public function goal()
    {
        return $this->belongsTo(SavingsGoal::class, 'savings_goal_id');
    }
}
