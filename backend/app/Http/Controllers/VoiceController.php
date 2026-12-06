<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

/**
 * Optional self-hosted voice adapters. Browser speech recognition and speech
 * synthesis work without any paid API. Whisper.cpp and Piper are activated only
 * when their local endpoints are configured.
 */
class VoiceController extends Controller
{
    public function transcribe(Request $request): JsonResponse
    {
        $request->validate(['audio' => ['required', 'file', 'max:20480']]);
        $url = (string) env('WHISPER_URL', '');

        if ($url === '') {
            return response()->json([
                'message' => 'Server-side speech recognition is not configured. Use the browser voice input, or configure a self-hosted Whisper.cpp endpoint with WHISPER_URL.',
                'browser_fallback' => true,
            ], 503);
        }

        $response = Http::timeout(60)->attach(
            'file', file_get_contents($request->file('audio')->getRealPath()), $request->file('audio')->getClientOriginalName()
        )->post(rtrim($url, '/').'/inference');

        if (! $response->successful()) {
            return response()->json(['message' => 'The local speech service did not return a transcript.', 'browser_fallback' => true], 502);
        }

        return response()->json(['transcript' => $response->json('text')]);
    }

    public function speak(Request $request): JsonResponse
    {
        $data = $request->validate(['text' => ['required', 'string', 'max:2000']]);
        $url = (string) env('PIPER_URL', '');

        if ($url === '') {
            return response()->json([
                'message' => 'Server-side speech synthesis is not configured. The portal uses the device voice. Configure a self-hosted Piper endpoint with PIPER_URL.',
                'browser_fallback' => true,
            ], 503);
        }

        $response = Http::timeout(30)->post(rtrim($url, '/').'/api/tts', ['text' => $data['text']]);
        if (! $response->successful()) {
            return response()->json(['message' => 'The local speech service is unavailable.', 'browser_fallback' => true], 502);
        }

        return response()->json(['audio_base64' => base64_encode($response->body()), 'mime' => 'audio/wav']);
    }
}
