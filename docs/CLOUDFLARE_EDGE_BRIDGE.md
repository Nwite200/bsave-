# Cloudflare Static Frontend + Temporary Edge Bridge

**Status:** temporary staging bridge. Not the Cloudflare-native financial API.
**Worker:** `bsave`
**URL:** https://bsave.easterntechexpo.workers.dev

## What is deployed

- Workers Static Assets serves the compiled React app from `frontend/dist`.
- SPA fallback is enabled for `/portal`, `/admin` and other client routes.
- A Worker script proxies only:
  - `/api/*`
  - `/sanctum/*`
  - `/storage/*`
- All other requests are served from Workers Static Assets.

The Worker adds the staging HTTP Basic Auth header server-side and rewrites the
upstream `Origin` to the Laravel staging stateful origin so Sanctum sessions and
CSRF work. Set-Cookie headers have any Domain attribute removed so the browser
stores the HttpOnly session cookie for the Cloudflare hostname.

The Basic Auth value exists only as a Worker secret (`STAGING_BASIC_AUTH`). It is
not in the browser bundle, Git or the Android APK.

## Verified

- Static `/` returns the compiled React HTML.
- `/portal` returns the SPA fallback.
- `/assets/*.js` returns the built bundle.
- `/sanctum/csrf-cookie` returns 204 and secure SameSite=None cookies.
- `/api/csrf-token` returns a session-bound token.
- `/api/auth/login` returns 200 for the demo customer.
- `/api/auth/me` works with the resulting session.
- Browser login through the Cloudflare URL reaches `/portal` and renders the dashboard.
- No browser console errors during the verified login.
- No staging secret is present in frontend source or APK.

## Git-connected Cloudflare build

Use the root `package.json` build command:

```bash
npm run build
# -> npm --prefix frontend ci && npm --prefix frontend run build
```

The Worker assets directory is `frontend/dist`. Do not commit `frontend/dist`; let Cloudflare build it. Deploy command: `npx wrangler deploy`.

## Limits

This is a temporary bridge to the Laravel staging backend. It does **not** make
the backend Cloudflare-native:
- no Workers financial API
- no D1 approval
- no R2, Queues, Workflows or Durable Objects for Budget S
- the Mac/Cloudflare Quick Tunnel running Laravel must remain online
- the bridge is not a production architecture and must be removed when the
  Workers financial API replaces Laravel

## Remove or replace

When the Workers API is ready, remove the proxy prefixes and the two secrets,
deploy the Workers API on the same origin, and point `VITE_API_BASE_URL` at it.
