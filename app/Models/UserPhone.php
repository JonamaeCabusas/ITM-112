<?php

namespace App\Models;


use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class UserPhone extends Model
{
    protected $fillable = ['user_id', 'name'];

    public function user(): BelongsTo
    {
        // This contact record belongs to one account.
        return $this->belongsTo(User::class);
    }

    /** Each contact record can have one phone number. */
    public function phone(): HasOne
    {
        return $this->hasOne(Phone::class);
    }
}