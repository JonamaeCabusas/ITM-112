<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_phones', function (Blueprint $table): void {
            // Keep the link optional so older contact rows can stay in the database.
            $table->foreignId('user_id')->nullable()->after('id')->constrained()->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('user_phones', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('user_id');
        });
    }
};
