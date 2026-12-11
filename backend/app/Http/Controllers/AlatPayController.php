<?php

namespace App\Http\Controllers;

use App\Exceptions\AlatPayException;
use App\Models\AlatPayWallet;
use App\Services\AlatPayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AlatPayController extends Controller
{
    public function __construct(private readonly AlatPayService $alatpay) {}

    public function show(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        return response()->json(['data' => $this->alatpay->overview($customer)]);
    }

    public function createWallet(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'bvn' => ['required', 'digits:11'],
            'email' => ['nullable', 'email', 'max:150'],
            'consent' => ['accepted'],
        ]);

        try {
            $result = $this->alatpay->createWallet($customer, $data['bvn'], $data['email'] ?? null);
        } catch (ValidationException $error) {
            throw $error;
        } catch (AlatPayException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json([
            'message' => $result['message'],
            'data' => $result['wallet'],
        ], 201);
    }

    public function verifyWallet(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $data = $request->validate([
            'otp' => ['required', 'digits:6'],
        ]);

        $wallet = $customer->alatPayWallet()->first();
        if (! $wallet) {
            throw ValidationException::withMessages(['otp' => 'Start the account setup first.']);
        }

        try {
            $result = $this->alatpay->verifyWallet($wallet, $data['otp']);
        } catch (ValidationException $error) {
            throw $error;
        } catch (AlatPayException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json([
            'message' => $result['message'],
            'data' => $result['wallet'],
        ]);
    }

    public function sync(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $wallet = $customer->alatPayWallet()->first();
        if (! $wallet?->isActive()) {
            throw ValidationException::withMessages(['wallet' => 'Your dedicated account is not active yet.']);
        }

        try {
            $result = $this->alatpay->syncWallet($wallet);
        } catch (AlatPayException $error) {
            return response()->json(['message' => $error->getMessage()], 422);
        }

        return response()->json([
            'message' => $result['credited'] > 0
                ? "{$result['credited']} new payment(s) credited."
                : 'No new payments found.',
            'data' => $result,
            'overview' => $this->alatpay->overview($customer->fresh()),
        ]);
    }

    public function collections(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        abort_unless($customer, 403);

        $collections = $customer->alatPayCollections()
            ->with('transaction')
            ->paginate(20)
            ->through(fn ($collection) => $this->alatpay->presentCollection($collection));

        return response()->json($collections);
    }
}
