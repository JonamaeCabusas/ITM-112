<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Student extends Model
{
    use HasFactory;

    protected $fillable = ['name'];

    /** A student can take many courses through the course_student link table. */
    public function courses(): BelongsToMany
    {
        // The course_student table stores which courses this student takes.
        return $this->belongsToMany(Course::class)->withTimestamps();
    }

    /** Connects this school profile to the login account. */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}