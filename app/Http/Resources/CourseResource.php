<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CourseResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // Keep course responses small and consistent for registration and profile screens.
        return [
            'id' => $this->id,
            'title' => $this->title,
        ];
    }
}
