export interface Env {
  ENVIRONMENT: string
  SERVICE_VERSION: string
}

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: SECURITY_HEADERS })
}

function serviceInfo(env: Env) {
  return {
    service: 'budget-s-api',
    status: 'phase-1-skeleton',
    version: env.SERVICE_VERSION ?? 'unknown',
    environment: env.ENVIRONMENT ?? 'unknown',
    migrated: false,
    note: 'Infrastructure smoke test only. No financial API, customer data or production resources are deployed.',
    endpoints: ['/health', '/api/health', '/api/migration/status'],
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health' || url.pathname === '/api/health') {
      if (request.method !== 'GET') {
        return json({ error: 'Method not allowed.' }, 405)
      }

      return json({
        status: 'ok',
        service: 'budget-s-api',
        environment: env.ENVIRONMENT ?? 'unknown',
        version: env.SERVICE_VERSION ?? 'unknown',
        timestamp: new Date().toISOString(),
      })
    }

    if (url.pathname === '/api/migration/status') {
      if (request.method !== 'GET') {
        return json({ error: 'Method not allowed.' }, 405)
      }

      return json({
        ...serviceInfo(env),
        phases: {
          phase0: 'complete',
          phase1: 'infrastructure-skeleton',
          phase2: 'not-started',
          phase3: 'not-started',
        },
        database: {
          d1Approved: false,
          reason: 'The mandatory D1 financial-integrity gate has not been run.',
        },
        production: {
          deployed: false,
          note: 'This Worker is a non-financial staging smoke test only.',
        },
      })
    }

    if (url.pathname === '/') {
      return json(serviceInfo(env))
    }

    return json({ error: 'Not found.' }, 404)
  },
}
