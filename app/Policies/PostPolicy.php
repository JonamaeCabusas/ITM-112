<?php

namespace App\Policies;

use App\Models\Post;
use App\Models\User;

class PostPolicy
{
    public function create(User $user): bool
    {
        return $user->isAdmin();
    }

    public function view(User $user, Post $post): bool
    {
        // Members can read admin announcements; admins can read posts from any author.
        return $user->isAdmin()
            || $post->user()->where('role', User::ROLE_ADMIN)->exists();
    }

    public function update(User $user, Post $post): bool
    {
        return $user->isAdmin();
    }

    public function delete(User $user, Post $post): bool
    {
        // Only admins can delete posts, using the same rule as editing.
        return $this->update($user, $post);
    }
}
