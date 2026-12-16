<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserPhoneResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // Pair the contact name with its phone details for the profile and account screens.
        return [
            'id' => $this->id,
            'name' => $this->name,
            'phone' => PhoneResource::make($this->whenLoaded('phone')),
        ];
    }
}
