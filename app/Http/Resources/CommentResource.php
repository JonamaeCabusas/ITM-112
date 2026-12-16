<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CommentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // Send only the comment details that the feed needs to display.
        return [
            'id' => $this->id,
            'body' => $this->body,
            'created_at' => $this->created_at,
        ];
    }
}
