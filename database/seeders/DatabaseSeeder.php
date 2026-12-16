<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    public function run(): void
    {
        // Seed courses first because student records are enrolled in them.
        $this->call([
            CourseSeeder::class,
            StudentSeeder::class,
        ]);

        // Optional accounts come from .env; no demo password is built into the application.
        $this->seedConfiguredUser('admin', User::ROLE_ADMIN);
        $this->seedConfiguredUser('standard_user', User::ROLE_STANDARD);

        $this->call(UserPhonePostCommentsSeeder::class);
    }

    private function seedConfiguredUser(string $account, string $role): void
    {
        $credentials = config("seeding.{$account}");

        if (collect($credentials)->every(fn ($value): bool => blank($value))) {
            // Skip this account unless its setup values were intentionally provided.
            return;
        }

        Validator::make($credentials, [
            'name' => ['required', 'string', 'max:255'],
            'username' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255'],
            'password' => [
                'required',
                'string',
                Password::min(12)->letters()->mixedCase()->numbers()->symbols(),
            ],
        ])->validate();

        $user = User::updateOrCreate(
            ['email' => $credentials['email']],
            [
                'name' => $credentials['name'],
                'username' => $credentials['username'],
                'password' => $credentials['password'],
            ],
        );

        $user->forceFill(['role' => $role])->save();

        if ($role === User::ROLE_STANDARD) {
            // A standard account should always have the profile shown on the People screen.
            $user->student()->firstOrCreate([], ['name' => $user->name]);
        }
    }
}