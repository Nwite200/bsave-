<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\IdentityVerificationService;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly AuditLogger $audit,
        private readonly IdentityVerificationService $identity,
    ) {}

    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'first_name' => ['required', 'string', 'max:80'],
            'last_name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:150', 'unique:users,email'],
            'phone' => ['required', 'string', 'max:20', 'unique:users,phone', 'regex:/^(\+?234|0)[789][01]\d{8}$/'],
            'password' => ['required', 'string', 'min:10', 'confirmed'],
            'terms' => ['accepted'],
            'privacy' => ['accepted'],
            'date_of_birth' => ['nullable', 'date', 'before:today', 'after:1900-01-01'],
            'gender' => ['nullable', 'in:male,female,other'],
            'bvn' => ['nullable', 'digits:11'],
            'nin' => ['nullable', 'digits:11'],
            'selfie' => ['nullable', 'file', 'image', 'mimes:jpg,jpeg,png', 'max:5120'],
        ], [
            'phone.regex' => 'Enter a valid Nigerian mobile number.',
            'terms.accepted' => 'You must accept the terms and conditions.',
            'privacy.accepted' => 'You must accept the privacy notice.',
        ]);

        $identityProvided = ! empty($data['bvn']) || ! empty($data['nin']) || $request->hasFile('selfie');
        if ($identityProvided) {
            $request->validate([
                'declare_accurate' => ['accepted'],
                'consent_identity' => ['accepted'],
            ], [
                'declare_accurate.accepted' => 'You must declare that the identity details belong to you.',
                'consent_identity.accepted' => 'You must consent to identity verification and review.',
            ]);
            $data['declare_accurate'] = true;
            $data['consent_identity'] = true;
        }

        $kycSummary = null;
        $user = DB::transaction(function () use ($data, &$kycSummary, $request) {
            $role = Role::where('slug', 'customer')->firstOrFail();
            $user = User::create([
                'name' => trim($data['first_name'].' '.$data['last_name']),
                'email' => strtolower($data['email']),
                'phone' => $this->normalisePhone($data['phone']),
                'password' => $data['password'],
                'role_id' => $role->id,
                'status' => 'active',
            ]);

            $customer = Customer::create([
                'user_id' => $user->id,
                'reference' => Customer::nextReference(),
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'phone' => $this->normalisePhone($data['phone']),
                'email' => strtolower($data['email']),
                'employment_type' => 'employed',
                'date_of_birth' => $data['date_of_birth'] ?? null,
                'gender' => $data['gender'] ?? null,
            ]);

            foreach (['terms' => '1.0', 'privacy' => '1.0', 'data_processing' => '1.0'] as $type => $version) {
                $customer->consents()->create([
                    'type' => $type,
                    'version' => $version,
                    'granted' => true,
                    'ip_address' => request()->ip(),
                    'user_agent' => Str::limit((string) request()->userAgent(), 500, ''),
                    'granted_at' => now(),
                ]);
            }

            if (! empty($data['bvn']) || ! empty($data['nin']) || $request->hasFile('selfie')) {
                $kycSummary = $this->identity->submit(
                    $customer,
                    ['bvn' => $data['bvn'] ?? null, 'nin' => $data['nin'] ?? null],
                    $request->file('selfie'),
                    $request->ip(),
                    (string) $request->userAgent(),
                );
            }

            return $user;
        });

        auth()->login($user);
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }
        $this->audit->record('auth.registered', 'Customer account created', $user);
        $this->notifications->inApp($user, 'Welcome to Budget S Bank', 'Your account is ready. Complete your profile and KYC to apply for a loan.', 'welcome');
        $this->issueEmailCode($user, 'verify');

        return response()->json([
            'message' => 'Account created. A verification code has been queued to your email.',
            'user' => (new \App\Http\Resources\UserResource($user->load('role', 'customer')))->resolve(),
            'kyc' => $kycSummary,
            'debug_code' => app()->isLocal() ? Cache::get($this->codeKey($user, 'verify')) : null,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', strtolower($credentials['email']))->first();

        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            $this->audit->record('auth.failed', 'Failed login attempt for '.$credentials['email']);
            throw ValidationException::withMessages(['email' => 'The provided credentials are incorrect.']);
        }

        if ($user->status !== 'active') {
            throw ValidationException::withMessages(['email' => 'This account is not active. Contact support.']);
        }

        if ($user->two_factor_enabled) {
            $challenge = $this->createTwoFactorChallenge($user);
            $this->audit->record('auth.2fa_challenge', 'Two-factor challenge issued', $user);

            return response()->json([
                'two_factor_required' => true,
                'challenge_token' => $challenge['token'],
                'destination' => $challenge['masked'],
                'debug_code' => app()->isLocal() ? $challenge['code'] : null,
            ], 202);
        }

        auth()->login($user, $request->boolean('remember'));
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }
        $user->update(['last_login_at' => now()]);
        $this->audit->record('auth.login', 'User signed in', $user);

        return response()->json(['user' => $this->userPayload($user)]);
    }

    public function staffLogin(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', strtolower($credentials['email']))->first();

        if (! $user || $user->isCustomer() || ! Hash::check($credentials['password'], $user->password)) {
            $this->audit->record('auth.staff_failed', 'Failed staff login attempt for '.$credentials['email']);

            throw ValidationException::withMessages(['email' => 'Staff credentials are incorrect. Use the customer sign-in for customer accounts.']);
        }

        if ($user->status !== 'active') {
            throw ValidationException::withMessages(['email' => 'This staff account is not active. Contact the administrator.']);
        }

        if ($user->two_factor_enabled) {
            $challenge = $this->createTwoFactorChallenge($user);

            return response()->json([
                'two_factor_required' => true,
                'challenge_token' => $challenge['token'],
                'destination' => $challenge['masked'],
                'debug_code' => app()->isLocal() ? $challenge['code'] : null,
            ], 202);
        }

        auth()->login($user, $request->boolean('remember'));
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }
        $user->update(['last_login_at' => now()]);
        $this->audit->record('auth.staff_login', 'Staff member signed in to the command centre', $user);

        return response()->json(['user' => $this->userPayload($user), 'portal' => 'staff']);
    }

    public function verifyTwoFactor(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'code' => ['required', 'digits:6'],
        ]);

        $challenge = DB::table('two_factor_challenges')->where('token', $data['challenge_token'])->first();
        if (! $challenge || $challenge->consumed_at || now()->greaterThan($challenge->expires_at)) {
            throw ValidationException::withMessages(['code' => 'This verification challenge has expired. Sign in again.']);
        }
        if ($challenge->attempts >= 5) {
            throw ValidationException::withMessages(['code' => 'Too many attempts. Sign in again.']);
        }
        if (! Hash::check($data['code'], $challenge->code_hash)) {
            DB::table('two_factor_challenges')->where('id', $challenge->id)->increment('attempts');

            throw ValidationException::withMessages(['code' => 'The verification code is incorrect.']);
        }

        DB::table('two_factor_challenges')->where('id', $challenge->id)->update(['consumed_at' => now()]);
        $user = User::findOrFail($challenge->user_id);
        auth()->login($user);
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }
        $user->update(['last_login_at' => now()]);
        $this->audit->record('auth.2fa_success', 'Two-factor verification passed', $user);

        return response()->json(['user' => $this->userPayload($user)]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load('role', 'customer', 'branch');

        return response()->json([
            'user' => (new \App\Http\Resources\UserResource($user))->resolve(),
            'unread_notifications' => $user->notifications()->whereNull('read_at')->count(),
            'regulatory' => [
                'status' => \App\Models\SystemSetting::get('regulatory_status', 'unapproved'),
                'live_lending_enabled' => app(\App\Services\RegulatoryGate::class)->liveLendingEnabled(),
            ],
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $this->audit->record('auth.logout', 'User signed out', $request->user());
        auth()->guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['message' => 'Signed out.']);
    }

    public function sendEmailCode(Request $request): JsonResponse
    {
        $this->issueEmailCode($request->user(), 'verify');

        return response()->json([
            'message' => app()->isLocal() ? 'Local development code generated.' : 'A verification code has been sent.',
            'debug_code' => app()->isLocal() ? Cache::get($this->codeKey($request->user(), 'verify')) : null,
        ]);
    }

    public function verifyEmail(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'digits:6']]);
        $key = $this->codeKey($request->user(), 'verify');
        $code = Cache::get($key);

        if (! $code || ! hash_equals((string) $code, $data['code'])) {
            throw ValidationException::withMessages(['code' => 'The verification code is incorrect or expired.']);
        }

        Cache::forget($key);
        $request->user()->forceFill(['email_verified_at' => now()])->save();
        $this->audit->record('auth.email_verified', 'Email address verified', $request->user());

        return response()->json(['message' => 'Email verified.', 'user' => $this->userPayload($request->user())]);
    }

    public function sendPhoneCode(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $code = (string) random_int(100000, 999999);
        DB::table('phone_verification_codes')->insert([
            'user_id' => $request->user()->id,
            'phone' => $customer->phone,
            'code_hash' => Hash::make($code),
            'attempts' => 0,
            'expires_at' => now()->addMinutes(10),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->notifications->inApp($request->user(), 'Phone verification code', 'Use code '.$code.' to verify your phone number. It expires in 10 minutes.', 'verification');

        return response()->json([
            'message' => 'A verification code has been queued to your phone. Delivery mode: '.app(\App\Services\CommunicationService::class)->deliveryMode('sms').'.',
            'debug_code' => app()->isLocal() ? $code : null,
        ]);
    }

    public function verifyPhone(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'digits:6']]);
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $record = DB::table('phone_verification_codes')
            ->where('user_id', $request->user()->id)
            ->whereNull('consumed_at')
            ->where('expires_at', '>', now())
            ->latest('id')->first();

        if (! $record || $record->attempts >= 5 || ! Hash::check($data['code'], $record->code_hash)) {
            if ($record) {
                DB::table('phone_verification_codes')->where('id', $record->id)->increment('attempts');
            }
            throw ValidationException::withMessages(['code' => 'The verification code is incorrect or expired.']);
        }

        DB::table('phone_verification_codes')->where('id', $record->id)->update(['consumed_at' => now()]);
        $customer->update(['phone_verified_at' => now()]);
        $this->audit->record('auth.phone_verified', 'Phone number verified', $customer);

        return response()->json(['message' => 'Phone verified.', 'customer' => $customer->fresh()]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email']]);
        $user = User::where('email', strtolower($data['email']))->first();
        if ($user) {
            $this->issueEmailCode($user, 'reset');
        }

        return response()->json([
            'message' => 'If the account exists, a reset code has been sent.',
            'debug_code' => (app()->isLocal() && $user) ? Cache::get($this->codeKey($user, 'reset')) : null,
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'code' => ['required', 'digits:6'],
            'password' => ['required', 'string', 'min:10', 'confirmed'],
        ]);

        $user = User::where('email', strtolower($data['email']))->firstOrFail();
        $key = $this->codeKey($user, 'reset');
        $code = Cache::get($key);
        if (! $code || ! hash_equals((string) $code, $data['code'])) {
            throw ValidationException::withMessages(['code' => 'The reset code is incorrect or expired.']);
        }

        Cache::forget($key);
        $user->update(['password' => $data['password']]);
        $this->audit->record('auth.password_reset', 'Password reset completed', $user);

        return response()->json(['message' => 'Password updated. You can now sign in.']);
    }

    private function issueEmailCode(User $user, string $purpose): void
    {
        $code = (string) random_int(100000, 999999);
        Cache::put($this->codeKey($user, $purpose), $code, now()->addMinutes(15));
        $this->notifications->inApp($user, 'Your Budget S Bank verification code', 'Use code '.$code.' to continue. It expires in 15 minutes.', 'verification');
        // Phase 1 uses the log mailer; real transactional email activates with SMTP credentials.
        app(\App\Services\CommunicationService::class)->send(
            $user->customer,
            'email',
            $purpose === 'reset' ? 'password_reset_code' : 'email_verification_code',
            ['name' => $user->name, 'code' => $code],
            null,
            'email-'.$purpose.'-'.$user->id.'-'.now()->timestamp,
            $user->email
        );
    }

    private function codeKey(User $user, string $purpose): string
    {
        return "verification:{$purpose}:{$user->id}";
    }

    private function createTwoFactorChallenge(User $user): array
    {
        $code = (string) random_int(100000, 999999);
        $token = Str::random(64);
        DB::table('two_factor_challenges')->insert([
            'user_id' => $user->id,
            'token' => $token,
            'code_hash' => Hash::make($code),
            'channel' => 'email',
            'destination_masked' => app(\App\Services\CommunicationService::class)->mask($user->email),
            'attempts' => 0,
            'expires_at' => now()->addMinutes(10),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->notifications->inApp($user, 'Sign-in verification', 'Your sign-in code is '.$code.'. It expires in 10 minutes.', 'verification');

        return ['token' => $token, 'code' => $code, 'masked' => app(\App\Services\CommunicationService::class)->mask($user->email)];
    }

    private function userPayload(User $user): array
    {
        return (new \App\Http\Resources\UserResource($user->load('role', 'customer', 'branch')))->resolve();
    }

    private function normalisePhone(string $phone): string
    {
        $digits = preg_replace('/\D+/', '', $phone);
        if (str_starts_with($digits, '234')) {
            return '+'.$digits;
        }
        if (str_starts_with($digits, '0')) {
            return '+234'.substr($digits, 1);
        }

        return '+234'.$digits;
    }
}
