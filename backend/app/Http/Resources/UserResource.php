<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'status' => $this->status,
            'email_verified_at' => $this->email_verified_at,
            'two_factor_enabled' => $this->two_factor_enabled,
            'role' => $this->role?->only(['id', 'slug', 'name']),
            'permissions' => $this->permissionSlugs(),
            'is_admin' => $this->canAccessAdmin(),
            'branch' => $this->branch?->only(['id', 'name', 'code']),
            'customer' => $this->whenLoaded('customer', fn () => [
                'id' => $this->customer->id,
                'reference' => $this->customer->reference,
                'full_name' => $this->customer->full_name,
                'phone' => $this->customer->phone,
                'kyc_status' => $this->customer->kyc_status,
                'phone_verified_at' => $this->customer->phone_verified_at,
                'onboarding_step' => $this->customer->onboarding_step,
            ]),
            'created_at' => $this->created_at,
        ];
    }
}
