<?php

use Illuminate\Support\Facades\Route;

$serveReactNativeApp = function () {
    $indexPath = public_path('mobile/index.html');

    // Give a clear setup error if the Expo web build has not been generated yet.
    abort_unless(
        is_file($indexPath),
        503,
        'The React Native web build is missing. Run "npm run build:web" from the mobile directory.'
    );

    return response(file_get_contents($indexPath), 200, [
        'Content-Type' => 'text/html; charset=UTF-8',
    ]);
};

Route::get('/', $serveReactNativeApp)->name('home');
Route::get('/login', $serveReactNativeApp)->name('login');
Route::get('/register', $serveReactNativeApp)->name('register');
Route::get('/dashboard', $serveReactNativeApp)->name('dashboard');
Route::get('/students', $serveReactNativeApp)->name('students.index');
// Let React Native web handle browser paths without catching any /api route.
Route::get('/{path}', $serveReactNativeApp)
    ->where('path', '^(?!api(?:/|$)).*');
