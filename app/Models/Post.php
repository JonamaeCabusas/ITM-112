<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Post extends Model
{
    use HasFactory;

    protected $fillable = [
        'title',
        'body',
        'attachment_path',
    ];

    /** Each post belongs to the user who published it. */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** A post can have multiple comments. */
    public function comments(): HasMany
    {
        return $this->hasMany(Comment::class);
    }
}
