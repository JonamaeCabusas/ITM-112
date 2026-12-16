<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Storage;

class PostResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $attachmentUrl = null;
        if ($this->attachment_path) {
            $storageUrl = Storage::disk('public')->url($this->attachment_path);
            $storagePath = parse_url($storageUrl, PHP_URL_PATH);
            if (! is_string($storagePath)) {
                throw new \LogicException('The public storage URL must include a path.');
            }

            $attachmentUrl = $request->getSchemeAndHttpHost().$storagePath;
        }

        // Turn a post and its loaded relationships into the JSON shape used by the app.
        return [
            'id' => $this->id,
            'title' => $this->title,
            'body' => $this->body,
            'author' => PostAuthorResource::make($this->whenLoaded('user')),
            'comments' => CommentResource::collection($this->whenLoaded('comments')),
            'attachment_url' => $attachmentUrl,
            'created_at' => $this->created_at,
        ];
    }
}
