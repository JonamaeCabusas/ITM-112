<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('is_active')->default(true);
        });

        Schema::table('students', function (Blueprint $table): void {
            // Unique user_id means one login account can link to only one student profile.
            $table->foreignId('user_id')->nullable()->unique()->constrained()->nullOnDelete();
        });

        // Give existing standard accounts a student profile so they can use the new link too.
        DB::table('users')
            ->where('role', 'standard')
            ->orderBy('id')
            ->get(['id', 'name'])
            ->each(function (object $user): void {
                DB::table('students')->insert([
                    'user_id' => $user->id,
                    'name' => $user->name,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            });
    }

    public function down(): void
    {
        // Remove the foreign key and unique rule before removing the column.
        Schema::table('students', function (Blueprint $table): void {
            $table->dropForeign(['user_id']);
            $table->dropUnique(['user_id']);
            $table->dropColumn('user_id');
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('is_active');
        });
    }
};
