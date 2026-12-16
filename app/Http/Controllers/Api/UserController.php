<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AdminUserResource;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class UserController extends Controller
{
    public function index(): AnonymousResourceCollection
    {
        return AdminUserResource::collection(
            User::query()->with(['userPhones.phone', 'student.courses'])->orderBy('name')->get()
        );
    }

    public function update(Request $request, User $user): AdminUserResource
    {
        // Contact IDs must belong to the account being edited, even if a request is changed by hand.
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'username' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('users', 'username')->ignore($user->id),
            ],
            'email' => [
                'sometimes',
                'required',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($user->id),
            ],
            'phone_number' => ['prohibited'],
            'contacts' => ['sometimes', 'array'],
            'contacts.*.id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('user_phones', 'id')->where('user_id', $user->id),
            ],
            'contacts.*.phone_number' => ['required', 'string', 'max:50'],
            'contact_phone_number' => ['sometimes', 'required', 'string', 'max:50'],
            'course_ids' => ['sometimes', 'array'],
            'course_ids.*' => ['required', 'integer', 'distinct', 'exists:courses,id'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        // An admin may add their own first number, but cannot create new contacts for other accounts.
        if (
            array_key_exists('contact_phone_number', $validated)
            && (! $request->user()->is($user) || ! $request->user()->isAdmin())
        ) {
            throw ValidationException::withMessages([
                'contact_phone_number' => ['You can only add a contact number to your own admin account.'],
            ]);
        }

        if (
            $request->user()->is($user)
            && array_key_exists('is_active', $validated)
            && ! $validated['is_active']
        ) {
            abort(403, 'You cannot deactivate your own account.');
        }

        $contactUpdates = $validated['contacts'] ?? [];
        $newContactPhoneNumber = $validated['contact_phone_number'] ?? null;
        unset($validated['contacts']);
        unset($validated['contact_phone_number']);

        // Save related changes together so a failed update does not leave the account half changed.
        DB::transaction(function () use ($validated, $contactUpdates, $newContactPhoneNumber, $user): void {
            $wasActive = $user->is_active;
            $profile = array_intersect_key($validated, array_flip(['name', 'username', 'email']));

            if ($profile !== []) {
                $user->update($profile);
            }

            if (array_key_exists('is_active', $validated)) {
                $user->forceFill(['is_active' => $validated['is_active']])->save();
            }

            if (array_key_exists('name', $profile)) {
                $user->userPhones()->update(['name' => $user->name]);
                $user->student()->update(['name' => $user->name]);
            }

            if (array_key_exists('course_ids', $validated)) {
                // Keep the student's course links in sync with the choices from the edit form.
                $student = $user->student()->firstOrCreate([], ['name' => $user->name]);
                $student->courses()->sync($validated['course_ids']);
            }

            foreach ($contactUpdates as $contactUpdate) {
                $userPhone = $user->userPhones()->findOrFail($contactUpdate['id']);
                $phone = $userPhone->phone;
                if (! $phone) {
                    // This edit can change a number, but it cannot create a missing contact record.
                    throw ValidationException::withMessages([
                        'contacts' => ['Only existing contact numbers can be edited.'],
                    ]);
                }
                $phone->update(['phone_number' => $contactUpdate['phone_number']]);
            }

            if ($newContactPhoneNumber !== null) {
                $userPhone = $user->userPhones()->first()
                    ?? $user->userPhones()->create(['name' => $user->name]);
                $phone = $userPhone->phone;

                if ($phone) {
                    $phone->update(['phone_number' => $newContactPhoneNumber]);
                } else {
                    $userPhone->phone()->create(['phone_number' => $newContactPhoneNumber]);
                }
            }

            if ($wasActive && ! $user->is_active) {
                $user->tokens()->delete();
            }
        });

        return AdminUserResource::make(
            $user->fresh()->load(['userPhones.phone', 'student.courses'])
        );
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        abort_if($request->user()->is($user), 403, 'You cannot deactivate your own account.');

        // Keep the user's history in the database, but stop the account from signing in.
        DB::transaction(function () use ($user): void {
            $user->forceFill(['is_active' => false])->save();
            $user->tokens()->delete();
        });

        return response()->json(null, 204);
    }
}
