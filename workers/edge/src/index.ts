interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  LARAVEL_STAGING_ORIGIN: string
  STAGING_BASIC_AUTH: string
}

const PROXY_PREFIXES = ['/api/', '/sanctum/', '/storage/']

function isProxyPath(pathname: string): boolean {
  return PROXY_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function rewriteCookie(cookie: string): string {
  // Laravel staging is host-only (SESSION_DOMAIN=null), but strip any Domain
  // attribute defensively so the browser stores the session for this Worker's
  // public hostname instead of the tunnel hostname.
  return cookie.replace(/;\s*Domain=[^;]+/gi, '')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/BudgetS-Bank-QA.apk') {
      const asset = await env.ASSETS.fetch(request)
      const headers = new Headers(asset.headers)
      headers.set('Content-Type', 'application/vnd.android.package-archive')
      headers.set('Content-Disposition', 'attachment; filename="BudgetS-Bank-QA.apk"')
      headers.set('Cache-Control', 'no-store')
      return new Response(asset.body, { status: asset.status, headers })
    }

    if (!isProxyPath(url.pathname)) {
      return env.ASSETS.fetch(request)
    }

    const origin = env.LARAVEL_STAGING_ORIGIN?.replace(/\/+$/, '')
    if (!origin || !env.STAGING_BASIC_AUTH) {
      return new Response(JSON.stringify({ message: 'Staging bridge is not configured.' }), {
        status: 503,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      })
    }

    const target = new URL(`${origin}${url.pathname}${url.search}`)
    const headers = new Headers(request.headers)
    headers.delete('host')
    headers.set('Authorization', `Basic ${env.STAGING_BASIC_AUTH}`)
    // Sanctum must treat the upstream request as the known staging frontend.
    headers.set('Origin', 'https://localhost')
    headers.set('Referer', 'https://localhost/')
    headers.set('X-Forwarded-Host', url.host)
    headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''))

    let upstream: Response
    try {
      upstream = await fetch(target.toString(), {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        redirect: 'manual',
      })
    } catch {
      return new Response(JSON.stringify({ message: 'The staging API is unreachable. Try again shortly.' }), {
        status: 502,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      })
    }

    const responseHeaders = new Headers()
    upstream.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'set-cookie') responseHeaders.set(key, value)
    })
    for (const cookie of upstream.headers.getSetCookie()) {
      responseHeaders.append('Set-Cookie', rewriteCookie(cookie))
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    })
  },
}
