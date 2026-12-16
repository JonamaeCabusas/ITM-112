<?php

return [
    'admin' => [
        'name' => env('SEED_ADMIN_NAME'),
        'username' => env('SEED_ADMIN_USERNAME'),
        'email' => env('SEED_ADMIN_EMAIL'),
        'password' => env('SEED_ADMIN_PASSWORD'),
    ],
    'standard_user' => [
        'name' => env('SEED_STANDARD_NAME'),
        'username' => env('SEED_STANDARD_USERNAME'),
        'email' => env('SEED_STANDARD_EMAIL'),
        'password' => env('SEED_STANDARD_PASSWORD'),
    ],
];
