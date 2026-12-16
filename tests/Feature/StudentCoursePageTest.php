<?php

use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('browser routes serve the shared React Native application', function () {
    foreach (['/', '/login', '/register', '/dashboard', '/students'] as $path) {
        $this->get($path)
            ->assertOk()
            ->assertSee('id="root"', false)
            ->assertSee('/mobile/_expo/static/js/web/', false);
    }
});
