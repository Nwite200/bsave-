export interface Env {
  DB: D1Database
  LEDGER: DurableObjectNamespace
  DOCUMENTS: R2Bucket
  EVENTS: Queue
  STAGING_TOKEN?: string
  KYC_FINGERPRINT_KEY?: string
  ENVIRONMENT?: string
  AUTH_HASH_ALGO?: string
  ALATPAY_MODE?: string
  ALATPAY_BASE_URL?: string
  ALATPAY_BUSINESS_ID?: string
  ALATPAY_SECRET_KEY?: string
  ALATPAY_WEBHOOK_SECRET?: string
  ALATPAY_BANK_NAME?: string
  ALATPAY_BANK_CODE?: string
  WEMA_PAYOUT_MODE?: string
  WEMA_PAYOUT_VERIFIED?: string
  WEMA_PAYOUT_ENVIRONMENT?: string
  WEMA_PAYOUT_BASE_URL?: string
  WEMA_PAYOUT_USERNAME?: string
  WEMA_PAYOUT_PASSWORD?: string
  WEMA_PAYOUT_VENDOR_ID?: string
  WEMA_PAYOUT_ENCRYPTION_KEY?: string
  WEMA_PAYOUT_IV?: string
  WEMA_PAYOUT_MIN_AMOUNT?: string
  WEMA_PAYOUT_MAX_AMOUNT?: string
  WEMA_PAYOUT_FEE?: string
}

const ALLOWED_ORIGINS = new Set([
  'https://budgetsavebank.com',
  'https://www.budgetsavebank.com',
  'https://portal.budgetsavebank.com',
  'https://api.budgetsavebank.com',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
  'http://localhost:4176',
  'http://127.0.0.1:4176',
])

export function cors(request: Request): Headers {
  const headers = new Headers()
  const origin = request.headers.get('origin') ?? ''
  if (ALLOWED_ORIGINS.has(origin)) {
    headers.set('access-control-allow-origin', origin)
    headers.set('vary', 'origin')
  }
  headers.set('access-control-allow-credentials', 'true')
  headers.set('access-control-allow-headers', 'content-type, x-staging-token, x-xsrf-token, x-requested-with')
  headers.set('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('x-frame-options', 'DENY')
  headers.set('referrer-policy', 'no-referrer')
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()')
  headers.set('cross-origin-opener-policy', 'same-origin')
  if (new URL(request.url).protocol === 'https:') headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains')
  return headers
}

export function json(body: unknown, status = 200, request?: Request): Response {
  const headers = request ? cors(request) : new Headers()
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'no-referrer')
  return new Response(JSON.stringify(body), { status, headers })
}

export function jsonCookies(body: unknown, status: number, request: Request, cookies: string[]): Response {
  const headers = cors(request)
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  for (const cookie of cookies) headers.append('set-cookie', cookie)
  return new Response(JSON.stringify(body), { status, headers })
}

export function validationError(request: Request, errors: Record<string, string[]>, status = 422): Response {
  return json({ message: Object.values(errors)[0]?.[0] ?? 'The given data was invalid.', errors }, status, request)
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get('cookie') ?? ''
  const cookies: Record<string, string> = {}
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (name) cookies[name] = decodeURIComponent(value)
  }
  return cookies
}

export function secureCookie(name: string, value: string, request: Request, options: { maxAge?: number; httpOnly?: boolean } = {}): string {
  const secure = new URL(request.url).protocol === 'https:'
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', `SameSite=${secure ? 'None' : 'Lax'}`]
  if (secure) parts.push('Secure')
  if (options.httpOnly) parts.push('HttpOnly')
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`)
  return parts.join('; ')
}

export function expiredCookie(name: string, request: Request): string {
  return secureCookie(name, '', request, { maxAge: 0, httpOnly: true })
}

export async function rateLimit(env: Env, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000)
  const start = now - (now % windowSeconds)
  const row: any = await env.DB.prepare('SELECT window_start, count FROM worker_rate_limits WHERE key = ?').bind(key).first()
  if (row && Number(row.window_start) === start && Number(row.count) >= limit) return false
  if (row && Number(row.window_start) === start) {
    await env.DB.prepare('UPDATE worker_rate_limits SET count = count + 1 WHERE key = ?').bind(key).run()
  } else {
    await env.DB.prepare('INSERT OR REPLACE INTO worker_rate_limits (key, window_start, count) VALUES (?, ?, 1)').bind(key, start).run()
  }
  return true
}

export function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D+/g, '')
  if (digits.startsWith('234')) return `+${digits}`
  if (digits.startsWith('0')) return `+234${digits.slice(1)}`
  return `+234${digits}`
}

export function isEmail(value: unknown): boolean {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}
