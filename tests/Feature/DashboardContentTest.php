<?php

use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('unauthenticated clients cannot create content through the API', function () {
    $this->postJson('/api/v1/posts', [
        'title' => 'Guest Post',
        'body' => 'This should not be saved.',
    ])->assertUnauthorized();

    $this->assertDatabaseCount('posts', 0);
    $this->assertDatabaseCount('students', 0);
});
