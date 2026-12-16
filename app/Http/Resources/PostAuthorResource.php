<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PostAuthorResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        // Share public author details only; keep email and recovery information private.
        return [
            'id' => $this->id,
            'name' => $this->name,
            'username' => $this->username,
            'role' => $this->role,
        ];
    }
}
