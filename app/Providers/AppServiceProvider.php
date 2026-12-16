<?php

namespace App\Providers;

use App\Models\User;
use App\Models\Post;
use App\Policies\PostPolicy;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Connect post permissions and the admin-only account-management permission.
        Gate::policy(Post::class, PostPolicy::class);
        Gate::define('manage-shared-records', fn (User $user): bool => $user->isAdmin());
    }
}
