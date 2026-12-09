import { writeFileSync } from 'node:fs'

// The Android shell loads the live Budget S origin. If the first request
// fails, Capacitor shows this bundled recovery page instead of a blank WebView.
// For a bundled APK the recovery page retries the local app shell; for a
// live-reload build it retries the configured dev origin.
const target = process.env.CAP_SERVER_URL || '/'
const apiOrigin = (process.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')
const safeTarget = target.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#F7F9F7" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" />
  <title>Budget S — Reconnect</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: #F7F9F7; color: #0B2117; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    main { width: min(420px, 100%); text-align: center; }
    .mark { width: 62px; height: 62px; margin: 0 auto 22px; display: grid; place-items: center; border-radius: 20px; background: #075C36; color: #fff; box-shadow: 0 18px 40px rgba(7, 92, 54, .22); }
    .mark svg { width: 32px; height: 32px; }
    .eyebrow { font-size: 10px; font-weight: 800; letter-spacing: .22em; text-transform: uppercase; color: #B07C00; }
    h1 { margin: 10px 0 0; font-size: clamp(28px, 8vw, 38px); line-height: 1; letter-spacing: -.045em; font-weight: 700; }
    p { margin: 16px auto 0; max-width: 34ch; font-size: 13px; line-height: 1.7; color: #5E6F67; }
    button { margin-top: 28px; width: 100%; min-height: 50px; border: 0; border-radius: 14px; background: #075C36; color: #fff; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
    button:active { transform: translateY(1px); }
    .note { margin-top: 18px; font-size: 10px; line-height: 1.6; color: #7A8A82; }
    .rule { width: 48px; height: 2px; margin: 22px auto 0; background: linear-gradient(90deg, transparent, #E6A800, transparent); }
    @media (prefers-reduced-motion: no-preference) { main { animation: rise .45s ease both; } @keyframes rise { from { opacity: 0; transform: translateY(10px); } } }
  </style>
</head>
<body>
  <main>
    <div class="mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none"><path d="M7 24 23 8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M12 7h13v13" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <p class="eyebrow">Budget S</p>
    <h1>You're offline.</h1>
    <p>We couldn't reach Budget S. Check your mobile data or Wi-Fi, then try again. Nothing you were working on has been sent.</p>
    <button id="retry" type="button">Try again</button>
    <div class="rule" aria-hidden="true"></div>
    <p class="note" role="status" aria-live="polite">Plan Better. Save Smarter. Grow Financially.</p>
  </main>
  <script>
    (function () {
      var target = "${safeTarget}";
      var button = document.getElementById('retry');
      var note = document.querySelector('.note');
      function retry() {
        button.disabled = true;
        note.textContent = 'Reconnecting…';
        window.location.assign(target);
      }
      button.addEventListener('click', retry);
      window.addEventListener('online', retry, { once: true });
    })();
  </script>
</body>
</html>
`

const outDir = process.env.BUILD_OUT_DIR || 'dist/customer'
writeFileSync(`${outDir}/offline.html`, html)
writeFileSync(`${outDir}/api-origin.txt`, apiOrigin ? `${apiOrigin}\n` : '')
console.log(`offline fallback written for ${target}`)
console.log(`API origin marker: ${apiOrigin || '(unset)'}`)
