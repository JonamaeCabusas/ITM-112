<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            // Existing and new accounts start as standard users, not admins.
            $table->string('role')->default('standard')->index();
        });

        Schema::table('posts', function (Blueprint $table): void {
            $table->string('attachment_path')->nullable();
        });

        $legacyDemoUser = DB::table('users')
            ->where('username', 'jona')
            ->where('email', 'cabusasjonamae@gmail.com')
            ->first(['id', 'password']);

        // Replace a known weak demo password instead of leaving it usable after upgrade.
        if ($legacyDemoUser && Hash::check('cabusas', $legacyDemoUser->password)) {
            DB::table('users')
                ->where('id', $legacyDemoUser->id)
                ->update([
                    'password' => Hash::make(Str::random(64)),
                    'updated_at' => now(),
                ]);
        }
    }

    public function down(): void
    {
        Schema::table('posts', function (Blueprint $table): void {
            $table->dropColumn('attachment_path');
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropIndex(['role']);
            $table->dropColumn('role');
        });
    }
};
