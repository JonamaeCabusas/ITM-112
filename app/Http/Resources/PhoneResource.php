<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PhoneResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // Return the number as a small nested object inside its contact.
        return [
            'id' => $this->id,
            'phone_number' => $this->phone_number,
        ];
    }
}
