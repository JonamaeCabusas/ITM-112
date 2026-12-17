<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CourseController;
use App\Http\Controllers\Api\PostController;
use App\Http\Controllers\Api\StudentController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // These routes must work before sign-in so new users can register and view courses.
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:5,1');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:5,1');
    Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:5,1');
    Route::get('/courses', [CourseController::class, 'index']);

    // Every route in this group needs a valid Sanctum bearer token.
    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/user', [AuthController::class, 'user']);
        Route::put('/user/recovery-question', [AuthController::class, 'setRecoveryQuestion']);
        Route::get('/users', [UserController::class, 'index'])->middleware('can:manage-shared-records');
        Route::patch('/users/{user}', [UserController::class, 'update'])->middleware('can:manage-shared-records');
        Route::delete('/users/{user}', [UserController::class, 'destroy'])->middleware('can:manage-shared-records');
        Route::post('/logout', [AuthController::class, 'logout']);

        Route::get('/students', [StudentController::class, 'index']);

        Route::get('/posts', [PostController::class, 'index']);
        Route::post('/posts', [PostController::class, 'store']);
        Route::patch('/posts/{post}', [PostController::class, 'update']);
        Route::delete('/posts/{post}', [PostController::class, 'destroy']);
        Route::get('/posts/{post}/comments', [PostController::class, 'comments']);
        Route::post('/posts/{post}/comments', [PostController::class, 'storeComment']);
    });
});
