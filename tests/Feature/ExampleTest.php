<?php

use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('the home page serves the React Native web application', function () {
    $this->get('/')
        ->assertOk()
        ->assertSee('id="root"', false)
        ->assertSee('/mobile/_expo/static/js/web/', false);
});
