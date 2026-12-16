<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    public const ROLE_ADMIN = 'admin';

    public const ROLE_STANDARD = 'standard';

    public const SECURITY_QUESTIONS = [
        'crush_name' => 'What is the first name of your crush?',
        'crush_location' => 'Where does your crush live?',
        'crush_age' => 'What is the age of your crush?',
    ];

    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /** These fields can be filled from normal account forms. */
    protected $fillable = [
        'name',
        'username',
        'email',
        'password',
    ];

    /** Never include passwords or recovery answers in an API response. */
    protected $hidden = [
        'password',
        'remember_token',
        'security_answer',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function posts(): HasMany
    {
        // One account can publish many posts.
        return $this->hasMany(Post::class);
    }

    public function userPhones(): HasMany
    {
        // Each account can have one or more contact records.
        return $this->hasMany(UserPhone::class);
    }

    public function student(): HasOne
    {
        // Each account is linked to at most one student profile.
        return $this->hasOne(Student::class);
    }

    public function isAdmin(): bool
    {
        // Keep role checks consistent instead of repeating string comparisons.
        return $this->role === self::ROLE_ADMIN;
    }
}
