<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminUserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // Admins need linked contacts and courses to manage an account from one screen.
        return [
            'id' => $this->id,
            'name' => $this->name,
            'username' => $this->username,
            'email' => $this->email,
            'role' => $this->role,
            'is_active' => $this->is_active,
            'has_security_question' => $this->security_question !== null
                && $this->security_answer !== null,
            'contacts' => UserPhoneResource::collection($this->whenLoaded('userPhones')),
            'student' => StudentResource::make($this->whenLoaded('student')),
        ];
    }
}
