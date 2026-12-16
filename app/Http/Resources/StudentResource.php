<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class StudentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'courses' => CourseResource::collection($this->whenLoaded('courses')),
            // Return phone details only to the owner of this student profile.
            'contacts' => $this->when(
                $this->user_id === $request->user()->id,
                fn () => UserPhoneResource::collection($this->user?->userPhones ?? collect())
            ),
            'created_at' => $this->created_at,
        ];
    }
}
