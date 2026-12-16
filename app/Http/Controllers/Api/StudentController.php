<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\StudentResource;
use App\Models\Student;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class StudentController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $students = Student::query()->with(['courses', 'user.userPhones.phone']);

        if (! $request->user()->isAdmin()) {
            // Standard users can only see the profile linked to their own account.
            $students->where('user_id', $request->user()->id);
        }

        return StudentResource::collection(
            $students->latest()->paginate(15)
        );
    }
}
