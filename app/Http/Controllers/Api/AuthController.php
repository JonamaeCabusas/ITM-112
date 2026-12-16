<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        // Check the whole form before creating any records, so bad input cannot leave partial data.
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'username' => ['required', 'string', 'max:255', 'unique:users,username'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'phone_number' => ['required', 'string', 'max:50'],
            'course_ids' => ['required', 'array', 'min:1'],
            'course_ids.*' => ['required', 'integer', 'distinct', 'exists:courses,id'],
            'security_question' => ['required', 'string', Rule::in(array_keys(User::SECURITY_QUESTIONS))],
            'security_answer' => ['required', 'string', 'max:255'],
            'password' => [
                'required',
                'string',
                'confirmed',
                PasswordRule::min(12)->letters()->mixedCase()->numbers()->symbols(),
            ],
        ]);

        unset($validated['password_confirmation']);

        $phoneNumber = $validated['phone_number'];
        $courseIds = $validated['course_ids'];
        unset($validated['phone_number'], $validated['course_ids']);
        $securityQuestion = $validated['security_question'];
        $securityAnswer = $validated['security_answer'];
        unset($validated['security_question'], $validated['security_answer']);

        // Create the account and all linked records together, or roll them all back if one step fails.
        $user = DB::transaction(function () use ($validated, $phoneNumber, $courseIds, $securityQuestion, $securityAnswer): User {
            $user = User::create($validated);
            $user->forceFill([
                // New registrations must never choose their own admin role.
                'role' => User::ROLE_STANDARD,
                // Keep the answer secret, just like a password.
                'security_question' => $securityQuestion,
                'security_answer' => Hash::make($this->normalizeSecurityAnswer($securityAnswer)),
            ])->save();
            $student = $user->student()->create(['name' => $user->name]);
            $student->courses()->sync($courseIds);
            $userPhone = $user->userPhones()->create(['name' => $user->name]);
            $userPhone->phone()->create(['phone_number' => $phoneNumber]);

            return $user;
        });
        $token = $user->createToken('react-native')->plainTextToken;

        return UserResource::make($user)
            ->additional(['token' => $token])
            ->response()
            ->setStatusCode(201);
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'username' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $user = User::query()->where('username', $credentials['username'])->first();

        if (! $user || ! $user->is_active || ! Hash::check($credentials['password'], $user->password)) {
            // Use one error for missing, inactive, and wrong-password accounts.
            Log::warning('API sign-in failed', [
                'username' => mb_substr($credentials['username'], 0, 100),
                'ip' => $request->ip(),
            ]);

            throw ValidationException::withMessages([
                'username' => ['The provided credentials are incorrect.'],
            ]);
        }

        $token = $user->createToken('react-native')->plainTextToken;

        return UserResource::make($user)->additional(['token' => $token])->response();
    }

    public function setRecoveryQuestion(Request $request): UserResource
    {
        $validated = $request->validate([
            'security_question' => ['required', 'string', Rule::in(array_keys(User::SECURITY_QUESTIONS))],
            'security_answer' => ['required', 'string', 'max:255'],
        ]);

        $user = $request->user();
        $user->forceFill([
            'security_question' => $validated['security_question'],
            'security_answer' => Hash::make($this->normalizeSecurityAnswer($validated['security_answer'])),
        ])->save();

        return UserResource::make($user);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'username' => ['required', 'string'],
            'security_question' => ['required', 'string', Rule::in(array_keys(User::SECURITY_QUESTIONS))],
            'security_answer' => ['required', 'string', 'max:255'],
            'password' => [
                'required',
                'string',
                'confirmed',
                PasswordRule::min(12)->letters()->mixedCase()->numbers()->symbols(),
            ],
        ]);

        $user = User::query()->where('username', $validated['username'])->first();

        if (
            ! $user
            || $user->security_question !== $validated['security_question']
            || ! $user->security_answer
            || ! Hash::check($this->normalizeSecurityAnswer($validated['security_answer']), $user->security_answer)
        ) {
            // Keep the recovery error the same so it does not reveal which detail was wrong.
            throw ValidationException::withMessages([
                'security_answer' => ['The recovery details are incorrect.'],
            ]);
        }

        // Change the password and revoke old sign-ins as one safe update.
        DB::transaction(function () use ($user, $validated): void {
            $user->forceFill([
                'password' => $validated['password'],
                'remember_token' => Str::random(60),
            ])->save();
            $user->tokens()->delete();

            event(new PasswordReset($user));
        });

        return response()->json(['message' => 'Your password has been reset.']);
    }

    private function normalizeSecurityAnswer(string $answer): string
    {
        // Treat answers with different letter case or extra outer spaces as the same answer.
        return mb_strtolower(trim($answer));
    }

    public function user(Request $request): UserResource
    {
        return UserResource::make($request->user());
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Logged out successfully.']);
    }
}
