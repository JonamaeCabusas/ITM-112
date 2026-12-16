<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\CourseResource;
use App\Models\Course;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CourseController extends Controller
{
    public function index(): AnonymousResourceCollection
    {
        // Sort courses so users see the same easy-to-scan list each time.
        return CourseResource::collection(Course::query()->orderBy('title')->get());
    }
}
