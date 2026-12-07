<?php

namespace App\Http\Controllers;

use App\Http\Resources\UserResource;
use App\Models\User;
use App\Models\WebAuthnCredential;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;
use lbuchs\WebAuthn\WebAuthn;
use lbuchs\WebAuthn\WebAuthnException;

/**
 * WebAuthn / passkey biometrics with stateless, signed, single-use ceremony
 * tokens. The private key stays in the device's secure enclave. Only the public
 * key, credential id and signature counter are stored server-side.
 */
class WebAuthnController extends Controller
{
    public function status(Request $request): JsonResponse
    {
        return response()->json([
            'supported' => true,
            'credentials' => $request->user()->webauthnCredentials()->latest()->get(['id', 'name', 'created_at', 'last_used_at']),
            'server_configured' => true,
            'note' => 'Biometrics are verified by this device. Budget S Bank stores only a public key and a signature counter.',
        ]);
    }

    public function registerOptions(Request $request): JsonResponse
    {
        $user = $request->user();
        $webauthn = $this->webauthn($request);
        $existing = $user->webauthnCredentials()->pluck('credential_id')->map(fn (string $id) => $this->decode($id))->all();

        $args = $webauthn->getCreateArgs((string) $user->id, $user->email, $user->name, 60, false, true, false, $existing);
        $challenge = $webauthn->getChallenge()->getBinaryString();

        return response()->json([
            'publicKey' => $args->publicKey,
            'ceremony_token' => $this->issue(['type' => 'register', 'user_id' => $user->id, 'challenge' => $this->encode($challenge)]),
        ]);
    }

    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'rawId' => ['required', 'string'],
            'clientDataJSON' => ['required', 'string'],
            'attestationObject' => ['required', 'string'],
            'transports' => ['nullable', 'array'],
            'name' => ['nullable', 'string', 'max:80'],
            'ceremony_token' => ['required', 'string'],
        ]);

        $state = $this->consume($data['ceremony_token'], 'register');
        $user = User::findOrFail($state['user_id']);
        if ($user->status !== 'active') {
            throw ValidationException::withMessages(['biometric' => 'This account is not active.']);
        }

        try {
            $result = $this->webauthn($request)->processCreate(
                $this->decodeBase64($data['clientDataJSON']),
                $this->decodeBase64($data['attestationObject']),
                $this->decode($state['challenge']),
                true,
                true,
                false
            );
        } catch (WebAuthnException $exception) {
            throw ValidationException::withMessages(['biometric' => 'Biometric registration could not be verified: '.$exception->getMessage()]);
        }

        if ($this->encode($result->credentialId) !== $data['rawId']) {
            throw ValidationException::withMessages(['biometric' => 'The credential returned by the device did not match.']);
        }

        if (WebAuthnCredential::where('credential_id', $data['rawId'])->where('user_id', '!=', $user->id)->exists()) {
            throw ValidationException::withMessages(['biometric' => 'This biometric credential is already registered to another account.']);
        }

        $credential = WebAuthnCredential::updateOrCreate(
            ['credential_id' => $data['rawId']],
            [
                'user_id' => $user->id,
                'name' => $data['name'] ?? $this->deviceLabel($request),
                'public_key' => $result->credentialPublicKey,
                'counter' => (int) ($result->signatureCounter ?? 0),
                'aaguid' => $result->AAGUID ?? null,
                'transports' => $data['transports'] ?? null,
            ]
        );

        app(AuditLogger::class)->record('auth.biometric_enrolled', 'Biometric credential enrolled', $credential);

        return response()->json([
            'message' => 'Fingerprint / Face ID sign-in is now enabled on this device.',
            'data' => $credential->only(['id', 'name', 'created_at', 'last_used_at']),
        ], 201);
    }

    public function loginOptions(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'portal' => ['required', 'in:customer,staff'],
        ]);

        $user = User::where('email', strtolower($data['email']))->first();
        $credentials = $user ? $user->webauthnCredentials()->get() : collect();

        if (! $user || $credentials->isEmpty() || ($data['portal'] === 'staff' && $user->isCustomer()) || ($data['portal'] === 'customer' && ! $user->isCustomer())) {
            throw ValidationException::withMessages(['biometric' => 'No biometric credential is registered for this account on this portal. Sign in with your password and enable it in security settings.']);
        }
        if ($user->status !== 'active') {
            throw ValidationException::withMessages(['biometric' => 'This account is not active.']);
        }

        $webauthn = $this->webauthn($request);
        $args = $webauthn->getGetArgs(
            $credentials->map(fn (WebAuthnCredential $credential) => $this->decode($credential->credential_id))->all(),
            60, false, false, false, false, true, true
        );
        $challenge = $webauthn->getChallenge()->getBinaryString();

        return response()->json([
            'publicKey' => $args->publicKey,
            'destination' => $this->mask($user->email),
            'ceremony_token' => $this->issue([
                'type' => 'login',
                'user_id' => $user->id,
                'portal' => $data['portal'],
                'challenge' => $this->encode($challenge),
            ]),
        ]);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'credential_id' => ['required', 'string'],
            'clientDataJSON' => ['required', 'string'],
            'authenticatorData' => ['required', 'string'],
            'signature' => ['required', 'string'],
            'ceremony_token' => ['required', 'string'],
        ]);

        $state = $this->consume($data['ceremony_token'], 'login');
        $credential = WebAuthnCredential::where('credential_id', $data['credential_id'])->first();
        if (! $credential || $credential->user_id !== $state['user_id']) {
            throw ValidationException::withMessages(['biometric' => 'This biometric credential is not recognised for this account.']);
        }

        $user = $credential->user;
        if (! $user || $user->status !== 'active') {
            throw ValidationException::withMessages(['biometric' => 'This account is not active.']);
        }
        if ($state['portal'] === 'staff' && $user->isCustomer()) {
            throw ValidationException::withMessages(['biometric' => 'Use the customer sign-in page for this account.']);
        }
        if ($state['portal'] === 'customer' && ! $user->isCustomer()) {
            throw ValidationException::withMessages(['biometric' => 'Use the staff sign-in page for this account.']);
        }

        $webauthn = $this->webauthn($request);
        try {
            $verified = $webauthn->processGet(
                $this->decodeBase64($data['clientDataJSON']),
                $this->decodeBase64($data['authenticatorData']),
                $this->decodeBase64($data['signature']),
                $credential->public_key,
                $this->decode($state['challenge']),
                $credential->counter,
                true,
                true
            );
        } catch (WebAuthnException $exception) {
            throw ValidationException::withMessages(['biometric' => 'Biometric verification failed: '.$exception->getMessage()]);
        }

        if (! $verified) {
            throw ValidationException::withMessages(['biometric' => 'Biometric verification failed.']);
        }

        $credential->update([
            'counter' => $webauthn->getSignatureCounter() ?? $credential->counter,
            'last_used_at' => now(),
        ]);

        Auth::login($user);
        $request->session()->regenerate();
        $user->update(['last_login_at' => now()]);
        app(AuditLogger::class)->record('auth.biometric_login', 'Biometric sign-in completed', $user);

        return response()->json([
            'user' => (new UserResource($user->load('role', 'customer', 'branch')))->resolve(),
            'message' => 'Signed in with biometrics.',
        ]);
    }

    public function destroy(Request $request, WebAuthnCredential $credential): JsonResponse
    {
        abort_unless($credential->user_id === $request->user()->id, 404);
        $credential->delete();
        app(AuditLogger::class)->record('auth.biometric_removed', 'Biometric credential removed', $credential);

        return response()->json(['message' => 'Biometric sign-in removed from this device.']);
    }

    private function webauthn(Request $request): WebAuthn
    {
        return new WebAuthn(config('app.name'), $request->getHost(), null, true);
    }

    private function issue(array $payload): string
    {
        $payload['exp'] = now()->addMinutes(2)->timestamp;
        $payload['nonce'] = bin2hex(random_bytes(8));
        $body = $this->encode(json_encode($payload));
        $signature = hash_hmac('sha256', $body, (string) config('app.key'), true);

        return $body.'.'.$this->encode($signature);
    }

    private function consume(string $token, string $expectedType): array
    {
        [$body, $signature] = array_pad(explode('.', $token, 2), 2, '');
        $expected = $this->encode(hash_hmac('sha256', $body, (string) config('app.key'), true));

        if (! $signature || ! hash_equals($expected, $signature)) {
            throw ValidationException::withMessages(['biometric' => 'The biometric ceremony token is invalid.']);
        }

        $payload = json_decode($this->decode($body), true);
        if (! is_array($payload) || ($payload['type'] ?? null) !== $expectedType || ($payload['exp'] ?? 0) < now()->timestamp) {
            throw ValidationException::withMessages(['biometric' => 'The biometric ceremony has expired. Try again.']);
        }

        $usedKey = 'webauthn:used:'.hash('sha256', $token);
        if (Cache::has($usedKey)) {
            throw ValidationException::withMessages(['biometric' => 'This biometric ceremony was already used.']);
        }
        Cache::put($usedKey, true, now()->addMinutes(5));

        return $payload;
    }

    private function encode(string $binary): string
    {
        return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
    }

    private function decode(string $value): string
    {
        $value = strtr($value, '-_', '+/');
        $value .= str_repeat('=', (4 - (strlen($value) % 4)) % 4);
        $decoded = base64_decode($value, true);
        if ($decoded === false) {
            throw ValidationException::withMessages(['biometric' => 'Invalid biometric encoding.']);
        }

        return $decoded;
    }

    private function decodeBase64(string $value): string
    {
        $decoded = base64_decode($value, true);
        if ($decoded === false) {
            throw ValidationException::withMessages(['biometric' => 'Invalid biometric payload.']);
        }

        return $decoded;
    }

    private function deviceLabel(Request $request): string
    {
        $agent = (string) $request->userAgent();
        foreach (['iPhone' => 'iPhone', 'iPad' => 'iPad', 'Android' => 'Android device', 'Macintosh' => 'Mac', 'Windows' => 'Windows device'] as $needle => $label) {
            if (str_contains($agent, $needle)) return $label;
        }

        return 'This device';
    }

    private function mask(string $email): string
    {
        [$name, $domain] = explode('@', $email, 2);

        return substr($name, 0, 2).'***@'.$domain;
    }
}
