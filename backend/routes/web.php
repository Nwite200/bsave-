<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});


Route::get('/BudgetS-Bank-QA.apk', function () {
    $path = public_path('BudgetS-Bank-QA.apk');
    abort_unless(is_file($path), 404);

    return response()->download($path, 'BudgetS-Bank-QA.apk', [
        'Content-Type' => 'application/vnd.android.package-archive',
    ]);
});
