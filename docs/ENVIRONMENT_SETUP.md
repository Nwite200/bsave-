# Environment Setup

## Requirements

PHP 8.3+ with BCMath/PDO PostgreSQL, Composer 2, Node 20+, PostgreSQL 16. Redis and Ollama are optional.

## Backend `.env` keys

```dotenv
APP_NAME="Budget S"
APP_ENV=local
APP_URL=http://localhost:8000
FRONTEND_URL=http://localhost:5180
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=budget_s
DB_USERNAME=your_user
DB_PASSWORD=
SESSION_DRIVER=database
SESSION_DOMAIN=localhost
SANCTUM_STATEFUL_DOMAINS=localhost:5180,127.0.0.1:5180,localhost:8000
CORS_ALLOWED_ORIGINS=http://localhost:5180,http://127.0.0.1:5180
QUEUE_CONNECTION=database
CACHE_STORE=database
COMPLIANCE_GATE_KEY=
AI_PROVIDER=rules
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2:3b
WHISPER_URL=
PIPER_URL=
```

Email/SMS/WhatsApp/payment/KYC credentials are intentionally absent. Add them only through provider integrations after approval. Never commit secrets.

## Setup

```bash
createdb budget_s && createdb budget_s_test
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate:fresh --seed
php artisan serve --port=8000
```

```bash
cd frontend
npm install
npm run dev -- --port 5180 --strictPort
```

Tests use the `budget_s_test` PostgreSQL database (`backend/phpunit.xml`). Python/Node are not runtime dependencies.

## Biometric sign-in

WebAuthn requires HTTPS in production (localhost is allowed in development). The relying-party ID is derived from the request host, so do not switch between `localhost` and `127.0.0.1` after enrolling a device. Browsers expose Face ID, Touch ID, Android fingerprint and Windows Hello through the platform authenticator; no paid biometric API is used.

## Optional self-hosted AI

Run Ollama separately, pull a small instruction model, set `AI_PROVIDER=ollama`; the deterministic assistant remains the fallback. Whisper.cpp/Piper endpoints are optional. No paid AI API is required.

## Ports

Budget S uses 5180 because 5173 is occupied by another local project in this workspace. Update Sanctum/CORS domains if you change the port.
