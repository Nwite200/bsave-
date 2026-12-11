import { LedgerDO } from './ledger/LedgerDO'

export { LedgerDO }

interface Env {
  DB: D1Database
  LEDGER: DurableObjectNamespace
  DOCUMENTS: R2Bucket
  EVENTS: Queue
  STAGING_TOKEN?: string
  ENVIRONMENT?: string
}

const ALLOWED_ORIGINS = new Set([
  'https://budgetsavebank.com',
  'https://www.budgetsavebank.com',
  'https://portal.budgetsavebank.com',
  'https://api.budgetsavebank.com',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
])

function cors(request: Request): Headers {
  const headers = new Headers()
  const origin = request.headers.get('origin') ?? ''
  if (ALLOWED_ORIGINS.has(origin)) {
    headers.set('access-control-allow-origin', origin)
    headers.set('vary', 'origin')
  }
  headers.set('access-control-allow-headers', 'content-type, x-staging-token')
  headers.set('access-control-allow-methods', 'GET, POST, OPTIONS')
  return headers
}

function json(body: unknown, status = 200, request?: Request): Response {
  const headers = request ? cors(request) : new Headers()
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  return new Response(JSON.stringify(body), { status, headers })
}

function unauthorized(request: Request): Response {
  return json({ error: 'unauthorized' }, 401, request)
}

function requireToken(request: Request, env: Env): Response | null {
  if (!env.STAGING_TOKEN) return json({ error: 'staging_token_not_configured' }, 503, request)
  if (request.headers.get('x-staging-token') !== env.STAGING_TOKEN) return unauthorized(request)
  return null
}

async function publicConfig(env: Env, request: Request): Promise<Response> {
  let stored: any = null
  try {
    stored = await env.DB.prepare("SELECT value FROM system_settings WHERE key = 'public_config'").first()
  } catch {
    stored = null
  }
  if (stored?.value) {
    try {
      return json(JSON.parse(String(stored.value)), 200, request)
    } catch {
      // fall through to the safe defaults
    }
  }

  return json({
    brand: {
      name: 'Budget S',
      legal_name: 'Budget Save International Limited',
      tagline: 'Banking that moves with you.',
      support_email: '',
      support_phone: '',
      address: '',
    },
    regulatory: {
      simulation_mode: true,
      status: 'simulation',
      notice: 'Budget Save is not a licensed bank or deposit-taking institution. Live disbursement is disabled.',
    },
    limits: { min_principal: 10000, max_principal: 50000000, min_months: 1, max_months: 60 },
  }, 200, request)
}

async function publicProducts(env: Env, request: Request): Promise<Response> {
  try {
    const rows = await env.DB.prepare(
      'SELECT id, name, slug, category, description, min_amount, max_amount, min_duration_months, max_duration_months, monthly_interest_rate, is_active FROM loan_products WHERE is_active = 1 ORDER BY id',
    ).all()
    return json({ data: rows.results ?? [] }, 200, request)
  } catch {
    return json({ data: [] }, 200, request)
  }
}

async function ledger(request: Request, env: Env): Promise<Response> {
  const auth = requireToken(request, env)
  if (auth) return auth

  const url = new URL(request.url)
  const path = url.pathname.replace(/^\/api\/ledger/, '') || '/'
  const stub = env.LEDGER.get(env.LEDGER.idFromName('NGN'))
  const target = new URL(request.url)
  target.pathname = path

  const upstream = await stub.fetch(new Request(target.toString(), {
    method: request.method,
    headers: { 'content-type': 'application/json' },
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text(),
  }))

  const headers = cors(request)
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  return new Response(upstream.body, { status: upstream.status, headers })
}

async function health(env: Env, request: Request): Promise<Response> {
  let database = 'unknown'
  try {
    await env.DB.prepare('SELECT 1').first()
    database = 'ok'
  } catch {
    database = 'error'
  }

  return json({
    status: 'ok',
    service: 'bsave-cloudflare-staging',
    environment: env.ENVIRONMENT ?? 'staging',
    database,
    ledger: 'durable-object',
    time: new Date().toISOString(),
  }, 200, request)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) })

    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'

    if (path === '/health' || path === '/up') return health(env, request)
    if (path === '/api/public/config') return publicConfig(env, request)
    if (path === '/api/public/products') return publicProducts(env, request)
    if (path.startsWith('/api/ledger')) return ledger(request, env)

    return json({ error: 'not_found', path }, 404, request)
  },

  async queue(batch: MessageBatch, _env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        console.log('bsave.event', JSON.stringify({ id: message.id, body: message.body }))
        message.ack()
      } catch {
        message.retry()
      }
    }
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    console.log('bsave.scheduled', JSON.stringify({ environment: env.ENVIRONMENT ?? 'staging', time: new Date().toISOString() }))
  },
}
