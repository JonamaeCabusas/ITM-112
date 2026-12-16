<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\CommentResource;
use App\Http\Resources\PostResource;
use App\Models\Post;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Throwable;

class PostController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        // Limit search text so requests stay small and predictable.
        $validated = $request->validate([
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
        ]);
        $search = trim($validated['search'] ?? '');

        $posts = Post::query()
            ->when(
                ! $request->user()->isAdmin(),
                // Standard users see only admin announcements; admins can see every post.
                fn (Builder $query) => $query->whereHas(
                    'user',
                    fn (Builder $query) => $query->where('role', User::ROLE_ADMIN)
                )
            )
            ->with(['user', 'comments'])
            ->when($search !== '', function (Builder $query) use ($search): void {
                $query->where(function (Builder $query) use ($search): void {
                    $query->where('title', 'like', "%{$search}%")
                        ->orWhere('body', 'like', "%{$search}%");
                });
            })
            ->latest()
            ->paginate(15)
            ->withQueryString();

        return PostResource::collection($posts);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('create', Post::class);
        $validated = $request->validate($this->postRules());
        $attachmentPath = $this->storeAttachment($request->file('attachment'));
        unset($validated['attachment']);
        $validated['attachment_path'] = $attachmentPath;

        // If saving the post fails, remove the image too so it does not become an orphan file.
        try {
            $post = $request->user()->posts()->create($validated)->load(['user', 'comments']);
        } catch (Throwable $exception) {
            if ($attachmentPath) {
                Storage::disk('public')->delete($attachmentPath);
            }

            throw $exception;
        }

        return PostResource::make($post)->response()->setStatusCode(201);
    }

    public function update(Request $request, Post $post): JsonResponse
    {
        $this->authorizePost($request, 'update', $post);
        $validated = $request->validate($this->postRules(partial: true));
        $oldAttachmentPath = $post->attachment_path;
        $newAttachmentPath = $this->storeAttachment($request->file('attachment'));

        unset($validated['attachment']);
        if ($newAttachmentPath) {
            $validated['attachment_path'] = $newAttachmentPath;
        }

        // Keep the old image unless the post update succeeds with a replacement.
        try {
            $post->update($validated);
        } catch (Throwable $exception) {
            if ($newAttachmentPath) {
                Storage::disk('public')->delete($newAttachmentPath);
            }

            throw $exception;
        }

        if ($newAttachmentPath && $oldAttachmentPath) {
            $this->deleteAttachment($oldAttachmentPath, $post->id);
        }

        return PostResource::make($post->load(['user', 'comments']))->response();
    }

    public function destroy(Request $request, Post $post): JsonResponse
    {
        $this->authorizePost($request, 'delete', $post);
        $attachmentPath = $post->attachment_path;
        $post->delete();

        // The database row is gone, so remove its stored image as well.
        if ($attachmentPath) {
            $this->deleteAttachment($attachmentPath, $post->id);
        }

        return response()->json(null, 204);
    }

    public function comments(Request $request, Post $post): AnonymousResourceCollection
    {
        $this->authorizePost($request, 'view', $post);

        return CommentResource::collection($post->comments()->latest()->get());
    }

    public function storeComment(Request $request, Post $post): JsonResponse
    {
        // The same rule allows members to comment on admin posts, but not other posts.
        $this->authorizePost($request, 'view', $post);

        $validated = $request->validate([
            'body' => ['required', 'string', 'max:2000'],
        ]);

        $comment = $post->comments()->create($validated);

        return CommentResource::make($comment)->response()->setStatusCode(201);
    }

    private function postRules(bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$required, 'string', 'max:255'],
            'body' => [$required, 'string', 'max:10000'],
            'attachment' => ['nullable', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
        ];
    }

    private function storeAttachment(?UploadedFile $attachment): ?string
    {
        if (! $attachment) {
            return null;
        }

        // postRules() checks the file type and size before it reaches this method.
        $path = $attachment->store('post-attachments', 'public');

        if (! $path) {
            throw new \RuntimeException('The post attachment could not be stored.');
        }

        return $path;
    }

    private function deleteAttachment(string $path, int $postId): void
    {
        if (! Storage::disk('public')->delete($path)) {
            Log::warning('A post attachment could not be removed', [
                'post_id' => $postId,
                'path' => $path,
            ]);
        }
    }

    private function authorizePost(Request $request, string $ability, Post $post): void
    {
        if ($request->user()->can($ability, $post)) {
            return;
        }

        // Keep a record of blocked attempts without writing private post content to the log.
        Log::warning('Unauthorized post access attempt', [
            'user_id' => $request->user()->id,
            'post_id' => $post->id,
            'action' => $ability,
            'ip' => $request->ip(),
        ]);

        abort(403);
    }
}
