<?php

use App\Models\Course;
use App\Models\Post;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Http\UploadedFile;

// These tests check the API's main flows, including what each account role is allowed to do.
// Clear the cached guard whenever a test switches bearer tokens between users.
uses(RefreshDatabase::class);

test('mobile users can register, sign in, fetch their profile, and revoke their token', function () {
    $password = 'SecurePass123!';
    $course = Course::create(['title' => 'BSIT']);
    $registration = [
        'name' => 'Mobile User',
        'username' => 'mobile-user',
        'email' => 'mobile@example.test',
        'phone_number' => '555-0100',
        'course_ids' => [$course->id],
        'security_question' => 'crush_name',
        'security_answer' => 'Alex',
        'password' => $password,
        'password_confirmation' => $password,
    ];

    $registrationWithoutCourses = $registration;
    unset($registrationWithoutCourses['course_ids']);
    $this->postJson('/api/v1/register', $registrationWithoutCourses)
        ->assertUnprocessable()
        ->assertJsonValidationErrors('course_ids');

    $this->postJson('/api/v1/register', $registration)
        ->assertCreated()
        ->assertJsonPath('data.name', 'Mobile User')
        ->assertJsonPath('data.username', 'mobile-user')
        ->assertJsonPath('data.role', User::ROLE_STANDARD)
        ->assertJsonPath('data.has_security_question', true)
        ->assertJsonStructure(['data' => ['id', 'name', 'username', 'email', 'role', 'has_security_question'], 'token'])
        ->assertJsonMissingPath('data.security_question')
        ->assertJsonMissingPath('data.security_answer');

    $registeredUser = User::where('username', 'mobile-user')->firstOrFail();
    expect(Hash::check('alex', $registeredUser->security_answer))->toBeTrue();
    $this->assertDatabaseHas('students', [
        'name' => 'Mobile User',
        'user_id' => $registeredUser->id,
    ]);
    $this->assertDatabaseHas('course_student', [
        'student_id' => $registeredUser->student->id,
        'course_id' => $course->id,
    ]);

    $otherStandard = User::factory()->create(['username' => 'other-standard']);
    $otherStandard->student()->create(['name' => 'Other Standard']);

    $this->withToken($this->postJson('/api/v1/login', [
        'username' => 'mobile-user',
        'password' => $password,
    ])->json('token'))
        ->getJson('/api/v1/students')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.name', 'Mobile User')
        ->assertJsonPath('data.0.courses.0.title', 'BSIT')
        ->assertJsonPath('data.0.contacts.0.phone.phone_number', '555-0100');

    $response = $this->postJson('/api/v1/login', [
        'username' => 'mobile-user',
        'password' => $password,
    ])->assertOk()->assertJsonStructure(['data' => ['id', 'username'], 'token']);

    $token = $response->json('token');

    $this->withToken($token)
        ->getJson('/api/v1/user')
        ->assertOk()
        ->assertJsonPath('data.username', 'mobile-user');

    $this->postJson('/api/v1/logout')
        ->assertOk()
        ->assertJsonPath('message', 'Logged out successfully.');
});

test('student and post endpoints require authentication while courses are public for registration', function () {
    $this->getJson('/api/v1/students')->assertUnauthorized();
    $this->getJson('/api/v1/courses')->assertOk();
    $this->getJson('/api/v1/posts')->assertUnauthorized();
});

test('student records are read-only and contacts are displayed without contact management endpoints', function () {
    $standard = User::factory()->create();
    $standard->forceFill(['role' => User::ROLE_STANDARD])->save();
    $standard->student()->create(['name' => $standard->name]);
    $standardContact = $standard->userPhones()->create(['name' => $standard->name]);
    $standardContact->phone()->create(['phone_number' => '555-0001']);
    $otherStandard = User::factory()->create();
    $otherStandard->student()->create(['name' => $otherStandard->name]);
    $otherContact = $otherStandard->userPhones()->create(['name' => $otherStandard->name]);
    $otherContact->phone()->create(['phone_number' => '555-0002']);
    $standardToken = $standard->createToken('test')->plainTextToken;

    $this->withToken($standardToken)
        ->postJson('/api/v1/students', [
            'name' => 'Not Authorized',
        ])
        ->assertMethodNotAllowed();

    $this->withToken($standardToken)->postJson('/api/v1/phone-directory', [
        'user_id' => $standard->id,
        'phone_number' => '555-0000',
    ])->assertNotFound();

    $this->withToken($standardToken)->getJson('/api/v1/phone-directory')
        ->assertNotFound();

    $this->withToken($standardToken)->getJson('/api/v1/students')
        ->assertOk()
        ->assertJsonPath('data.0.name', $standard->name)
        ->assertJsonPath('data.0.contacts.0.phone.phone_number', '555-0001')
        ->assertJsonMissing(['phone_number' => '555-0002']);

    Auth::forgetGuards();
    $admin = User::factory()->create();
    $admin->forceFill(['role' => User::ROLE_ADMIN])->save();
    expect($admin->fresh()->isAdmin())->toBeTrue();
    $adminToken = $admin->createToken('test')->plainTextToken;

    $this->withToken($adminToken)
        ->getJson('/api/v1/user')
        ->assertOk()
        ->assertJsonPath('data.role', User::ROLE_ADMIN);

    $this->withToken($adminToken)->getJson('/api/v1/students')
        ->assertOk()
        ->assertJsonStructure(['data', 'links', 'meta']);

    $this->withToken($adminToken)->postJson('/api/v1/phone-directory', [
        'user_id' => $standard->id,
        'phone_number' => '555-0123',
    ])->assertNotFound();

    $this->withToken($adminToken)->getJson('/api/v1/users')
        ->assertOk()
        ->assertJsonFragment(['id' => $admin->id])
        ->assertJsonFragment(['phone_number' => '555-0001']);

    Auth::forgetGuards();
    $this->withToken($standardToken)->getJson('/api/v1/users')->assertForbidden();
});

test('admins can manage linked member accounts and deactivate without deleting records', function () {
    $admin = User::factory()->create();
    $admin->forceFill(['role' => User::ROLE_ADMIN])->save();
    $member = User::factory()->create(['username' => 'linked-member']);
    $contact = $member->userPhones()->create(['name' => $member->name]);
    $contact->phone()->create(['phone_number' => '555-0400']);
    $course = Course::create(['title' => 'NCC Information Technology']);
    $adminToken = $admin->createToken('admin')->plainTextToken;
    $memberToken = $member->createToken('member')->plainTextToken;

    $this->withToken($adminToken)->patchJson("/api/v1/users/{$admin->id}", [
        'contact_phone_number' => '555-0900',
    ])->assertOk()
        ->assertJsonPath('data.contacts.0.phone.phone_number', '555-0900');

    $this->withToken($adminToken)->patchJson("/api/v1/users/{$member->id}", [
        'contact_phone_number' => '555-0999',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('contact_phone_number');

    Auth::forgetGuards();
    $this->withToken($memberToken)->patchJson("/api/v1/users/{$member->id}", [
        'name' => 'Changed by member',
    ])->assertForbidden();

    Auth::forgetGuards();
    $this->withToken($adminToken)->patchJson("/api/v1/users/{$member->id}", [
        'contacts' => [[
            'id' => $contact->id,
            'phone_number' => '555-0410',
        ]],
    ])->assertOk()
        ->assertJsonPath('data.contacts.0.phone.phone_number', '555-0410');

    $this->withToken($adminToken)->patchJson("/api/v1/users/{$member->id}", [
        'contacts' => [[
            'id' => 999999,
            'phone_number' => '555-9999',
        ]],
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('contacts.0.id');

    $this->withToken($adminToken)->patchJson("/api/v1/users/{$member->id}", [
        'name' => 'Campus Member',
        'username' => 'linked-member',
        'email' => $member->email,
        'course_ids' => [$course->id],
    ])->assertOk()
        ->assertJsonPath('data.name', 'Campus Member')
        ->assertJsonPath('data.contacts.0.phone.phone_number', '555-0410')
        ->assertJsonPath('data.student.name', 'Campus Member')
        ->assertJsonPath('data.student.courses.0.title', 'NCC Information Technology')
        ->assertJsonPath('data.is_active', true);

    Auth::forgetGuards();
    $this->withToken($adminToken)->getJson('/api/v1/users')
        ->assertOk()
        ->assertJsonFragment(['phone_number' => '555-0410'])
        ->assertJsonFragment(['title' => 'NCC Information Technology']);

    $this->withToken($adminToken)->deleteJson("/api/v1/users/{$member->id}")
        ->assertNoContent();

    expect($member->fresh()->is_active)->toBeFalse();
    $this->assertDatabaseHas('users', ['id' => $member->id, 'name' => 'Campus Member']);
    $this->assertDatabaseHas('phones', ['phone_number' => '555-0410']);
    $this->assertDatabaseHas('phones', ['phone_number' => '555-0900']);
    $this->assertDatabaseHas('students', ['user_id' => $member->id, 'name' => 'Campus Member']);
    $this->assertDatabaseHas('course_student', [
        'student_id' => $member->fresh()->student->id,
        'course_id' => $course->id,
    ]);
    Auth::forgetGuards();
    $this->withToken($memberToken)->getJson('/api/v1/user')->assertUnauthorized();
    $this->postJson('/api/v1/login', [
        'username' => 'linked-member',
        'password' => 'password',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('username');

    Auth::forgetGuards();
    $this->withToken($adminToken)->patchJson("/api/v1/users/{$member->id}", [
        'is_active' => true,
    ])->assertOk()
        ->assertJsonPath('data.is_active', true);

    $this->withToken($adminToken)->deleteJson("/api/v1/users/{$admin->id}")
        ->assertForbidden();
});

test('one account can have independent active login tokens', function () {
    $user = User::factory()->create(['username' => 'multi-browser']);
    $login = [
        'username' => 'multi-browser',
        'password' => 'password',
    ];

    $firstToken = $this->postJson('/api/v1/login', $login)->assertOk()->json('token');
    $secondToken = $this->postJson('/api/v1/login', $login)->assertOk()->json('token');

    expect($secondToken)->not->toBe($firstToken);

    $this->withToken($firstToken)->getJson('/api/v1/user')
        ->assertOk()
        ->assertJsonPath('data.id', $user->id);
    Auth::forgetGuards();
    $this->withToken($secondToken)->getJson('/api/v1/user')
        ->assertOk()
        ->assertJsonPath('data.id', $user->id);

    Auth::forgetGuards();
    $this->withToken($firstToken)->postJson('/api/v1/logout')->assertOk();
    Auth::forgetGuards();
    $this->withToken($firstToken)->getJson('/api/v1/user')->assertUnauthorized();
    Auth::forgetGuards();
    $this->withToken($secondToken)->getJson('/api/v1/user')->assertOk();
});

test('existing users can configure a recovery question after signing in', function () {
    $user = User::factory()->create(['username' => 'legacy-user']);
    $token = $user->createToken('setup')->plainTextToken;

    $this->withToken($token)->getJson('/api/v1/user')
        ->assertOk()
        ->assertJsonPath('data.has_security_question', false);

    $this->withToken($token)->putJson('/api/v1/user/recovery-question', [
        'security_question' => 'crush_location',
        'security_answer' => '  Example City ',
    ])->assertOk()
        ->assertJsonPath('data.has_security_question', true)
        ->assertJsonMissingPath('data.security_answer');

    expect(Hash::check('example city', $user->fresh()->security_answer))->toBeTrue();
});

test('security question recovery resets the password and revokes existing API tokens', function () {
    $user = User::factory()->create(['username' => 'password-reset-user']);
    $user->forceFill([
        'security_question' => 'crush_name',
        'security_answer' => Hash::make('alex'),
    ])->save();
    $existingToken = $user->createToken('existing-session')->plainTextToken;
    $newPassword = 'NewSecurePass456!';

    $this->postJson('/api/v1/reset-password', [
        'username' => 'password-reset-user',
        'security_question' => 'crush_name',
        'security_answer' => 'incorrect',
        'password' => $newPassword,
        'password_confirmation' => $newPassword,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('security_answer');

    $this->postJson('/api/v1/reset-password', [
        'username' => 'password-reset-user',
        'security_question' => 'crush_name',
        'security_answer' => '  aLeX ',
        'password' => $newPassword,
        'password_confirmation' => $newPassword,
    ])->assertOk()
        ->assertJsonPath('message', 'Your password has been reset.');

    expect(Hash::check($newPassword, $user->fresh()->password))->toBeTrue();

    Auth::forgetGuards();
    $this->withToken($existingToken)->getJson('/api/v1/user')->assertUnauthorized();

    $this->postJson('/api/v1/login', [
        'username' => 'password-reset-user',
        'password' => $newPassword,
    ])->assertOk();
});

test('email password reset endpoint is no longer available', function () {
    $this->postJson('/api/v1/forgot-password', ['email' => 'user@example.test'])
        ->assertNotFound();
});

test('admins can publish posts and standard users only see and comment on admin posts', function () {
    $admin = User::factory()->create(['username' => 'api-admin']);
    $admin->forceFill(['role' => User::ROLE_ADMIN])->save();
    $standard = User::factory()->create(['username' => 'api-user']);
    $standard->forceFill(['role' => User::ROLE_STANDARD])->save();
    $adminToken = $admin->createToken('admin')->plainTextToken;
    $standardToken = $standard->createToken('standard')->plainTextToken;

    $postResponse = $this->withToken($adminToken)->postJson('/api/v1/posts', [
        'title' => 'API Post',
        'body' => 'Created by the campus admin.',
    ])
        ->assertCreated()
        ->assertJsonPath('data.author.username', 'api-admin')
        ->assertJsonMissingPath('data.author.email');

    $postId = $postResponse->json('data.id');
    $standardPost = $standard->posts()->create([
        'title' => 'Standard post',
        'body' => 'Standard users cannot publish or view this.',
    ]);
    Auth::forgetGuards();

    $this->withToken($standardToken)->getJson('/api/v1/posts')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $postId);

    $this->withToken($standardToken)->postJson('/api/v1/posts', [
        'title' => 'Blocked post',
        'body' => 'Standard accounts cannot publish.',
    ])->assertForbidden();

    $this->withToken($standardToken)->postJson("/api/v1/posts/{$postId}/comments", [
        'body' => 'API comment',
    ])
        ->assertCreated()
        ->assertJsonPath('data.body', 'API comment');

    $this->withToken($standardToken)->getJson('/api/v1/posts?search=campus')
        ->assertOk()
        ->assertJsonPath('data.0.id', $postId);

    $this->withToken($standardToken)->getJson("/api/v1/posts/{$postId}/comments")
        ->assertOk()
        ->assertJsonPath('data.0.body', 'API comment');

    $this->withToken($standardToken)->getJson("/api/v1/posts/{$standardPost->id}/comments")
        ->assertForbidden();
    $this->withToken($standardToken)->postJson("/api/v1/posts/{$standardPost->id}/comments", [
        'body' => 'Cannot comment on a standard user post.',
    ])->assertForbidden();

    Auth::forgetGuards();
    $this->withToken($adminToken)->getJson('/api/v1/posts')
        ->assertOk()
        ->assertJsonCount(2, 'data');
});

test('only admins can edit or delete posts', function () {
    $owner = User::factory()->create();
    $owner->forceFill(['role' => User::ROLE_STANDARD])->save();
    $admin = User::factory()->create();
    $admin->forceFill(['role' => User::ROLE_ADMIN])->save();
    $post = $owner->posts()->create(['title' => 'Owned post', 'body' => 'Original body']);
    $adminPost = $admin->posts()->create(['title' => 'Admin post', 'body' => 'Campus announcement.']);
    expect($post->user_id)->toBe($owner->id);
    $ownerToken = $owner->createToken('owner')->plainTextToken;

    $this->withToken($ownerToken)
        ->patchJson("/api/v1/posts/{$post->id}", ['title' => 'Hijacked'])
        ->assertForbidden();
    $this->withToken($ownerToken)->deleteJson("/api/v1/posts/{$post->id}")->assertForbidden();
    $this->withToken($ownerToken)->patchJson("/api/v1/posts/{$adminPost->id}", ['title' => 'Hijacked'])
        ->assertForbidden();
    $this->withToken($ownerToken)->deleteJson("/api/v1/posts/{$adminPost->id}")->assertForbidden();
    $this->assertDatabaseHas('posts', ['id' => $post->id, 'title' => 'Owned post']);

    Auth::forgetGuards();
    $adminToken = $admin->createToken('admin')->plainTextToken;
    $this->withToken($adminToken)->patchJson("/api/v1/posts/{$post->id}", ['title' => 'Updated by admin'])
        ->assertOk()
        ->assertJsonPath('data.title', 'Updated by admin');

    $this->withToken($adminToken)
        ->deleteJson("/api/v1/posts/{$post->id}")
        ->assertNoContent();
    $this->assertDatabaseMissing('posts', ['id' => $post->id]);
});

test('post attachments accept valid images and reject invalid files', function () {
    Storage::fake('public');
    $user = User::factory()->create();
    $user->forceFill(['role' => User::ROLE_ADMIN])->save();
    $token = $user->createToken('test')->plainTextToken;

    $response = $this->withToken($token)->post('http://192.0.2.10:8000/api/v1/posts', [
        'title' => 'Photo post',
        'body' => 'An image attachment.',
        'attachment' => UploadedFile::fake()->createWithContent(
            'photo.png',
            base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'),
        ),
        ], ['Accept' => 'application/json'])->assertCreated();

    $post = Post::findOrFail($response->json('data.id'));
    $attachmentUrl = $response->json('data.attachment_url');
    $this->assertSame('192.0.2.10', parse_url($attachmentUrl, PHP_URL_HOST));
    $this->assertSame(8000, parse_url($attachmentUrl, PHP_URL_PORT));
    $this->assertSame('/storage/'.$post->attachment_path, parse_url($attachmentUrl, PHP_URL_PATH));
    Storage::disk('public')->assertExists($post->attachment_path);
    expect($post->attachment_path)->not->toBeNull();
    $oldAttachmentPath = $post->attachment_path;

    $this->withToken($token)->post("/api/v1/posts/{$post->id}", [
        '_method' => 'PATCH',
        'title' => 'Updated photo post',
        'body' => 'The image has been replaced.',
        'attachment' => UploadedFile::fake()->createWithContent(
            'replacement.png',
            base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'),
        ),
    ], ['Accept' => 'application/json'])
        ->assertOk()
        ->assertJsonPath('data.title', 'Updated photo post');

    $post->refresh();
    expect($post->attachment_path)->not->toBe($oldAttachmentPath);
    Storage::disk('public')->assertMissing($oldAttachmentPath);
    Storage::disk('public')->assertExists($post->attachment_path);

    $this->postJson('/api/v1/posts', [
        'title' => 'Invalid attachment',
        'body' => 'A text file is not an image.',
        'attachment' => UploadedFile::fake()->create('notes.txt', 10, 'text/plain'),
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('attachment');
});

test('mobile endpoints return validation errors for invalid input', function () {
    $user = User::factory()->create();
    $user->forceFill(['role' => User::ROLE_ADMIN])->save();
    $token = $user->createToken('test')->plainTextToken;

    $this->withToken($token)
        ->postJson('/api/v1/posts', ['title' => 'Missing body'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['body']);

    $this->postJson('/api/v1/login', [
        'username' => 'missing-user',
        'password' => 'incorrect',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['username']);
});

test('registration rejects weak passwords and cannot grant an admin role', function () {
    $course = Course::create(['title' => 'BSIT']);
    $this->postJson('/api/v1/register', [
        'name' => 'New User',
        'username' => 'new-user',
        'email' => 'new-user@example.test',
        'phone_number' => '555-0199',
        'course_ids' => [$course->id],
        'security_question' => 'crush_name',
        'security_answer' => 'Taylor',
        'security_question' => 'crush_name',
        'security_answer' => 'Taylor',
        'password' => 'password123',
        'password_confirmation' => 'password123',
        'role' => User::ROLE_ADMIN,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('password');

    $this->postJson('/api/v1/register', [
        'name' => 'New User',
        'username' => 'new-user',
        'email' => 'new-user@example.test',
        'phone_number' => '555-0199',
        'course_ids' => [$course->id],
        'security_question' => 'crush_name',
        'security_answer' => 'Taylor',
        'password' => 'SecurePass123!',
        'password_confirmation' => 'SecurePass123!',
        'role' => User::ROLE_ADMIN,
    ])->assertCreated()
        ->assertJsonPath('data.role', User::ROLE_STANDARD);
});

test('failed login attempts are rate limited and logged without passwords', function () {
    Log::spy();

    for ($attempt = 0; $attempt < 5; $attempt++) {
        $this->postJson('/api/v1/login', [
            'username' => 'missing-user',
            'password' => 'SensitiveGuess123!',
        ])->assertUnprocessable();
    }

    $this->postJson('/api/v1/login', [
        'username' => 'missing-user',
        'password' => 'SensitiveGuess123!',
    ])->assertStatus(429);

    Log::shouldHaveReceived('warning')->withArgs(function (string $message, array $context): bool {
        return $message === 'API sign-in failed'
            && ! array_key_exists('password', $context);
    })->atLeast()->once();
});
