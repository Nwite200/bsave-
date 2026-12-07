import {
  CSRF_COOKIE,
  REMEMBER_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSession,
  deleteSession,
  findUserByEmail,
  findUserById,
  permissionSlugs,
  readSession,
  sessionFromRequest,
  toUserPayload,
  type SessionRow,
} from './session'
import {
  JSON_HEADERS,
  csrfMismatch,
  json,
  methodNotAllowed,
  serializeCookie,
  unauthorised,
  validationError,
  withCookies,
} from './http'
import { verifyPassword } from './password'
import { audit, consumeRateLimit, forbiddenOrigin, originAllowed, rateLimited } from './security'

export interface Env {
  ENVIRONMENT: string
  SERVICE_VERSION: string
  DB: D1Database
  ALLOWED_ORIGINS?: string
}

const CSRF_COOKIE_MAX_AGE = SESSION_TTL_SECONDS

function isSecure(url: URL): boolean {
  return url.protocol === 'https:'
}

function sessionCookies(session: SessionRow, url: URL, maxAge: number): string[] {
  const secure = isSecure(url)
  return [
    serializeCookie(SESSION_COOKIE, session.id, {
      httpOnly: true,
      sameSite: 'Lax',
      secure,
      maxAge,
    }),
    serializeCookie(CSRF_COOKIE, session.csrf_token, {
      httpOnly: false,
      sameSite: 'Lax',
      secure,
      maxAge,
    }),
  ]
}

function clearedCookies(url: URL): string[] {
  const secure = isSecure(url)
  return [
    serializeCookie(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'Lax', secure, maxAge: 0 }),
    serializeCookie(CSRF_COOKIE, '', { httpOnly: false, sameSite: 'Lax', secure, maxAge: 0 }),
  ]
}

function secondsRemaining(expiresAt: string): number {
  return Math.max(0, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000))
}

async function ensureCsrfSession(db: D1Database, request: Request): Promise<{ session: SessionRow; created: boolean }> {
  const existing = await readSession(db, request)
  if (existing) return { session: existing, created: false }
  const session = await createSession(db, null, request)
  return { session, created: true }
}

async function csrfGuard(db: D1Database, request: Request): Promise<{ session: SessionRow } | Response> {
  const session = await readSession(db, request)
  if (!session) return csrfMismatch()
  const header = request.headers.get('x-xsrf-token') ?? request.headers.get('x-csrf-token') ?? ''
  if (!header || header !== session.csrf_token) return csrfMismatch()
  return { session }
}

async function handleCsrf(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed()
  const { session, created } = await ensureCsrfSession(env.DB, request)
  const response = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  if (!created) return withCookies(response, [])
  return withCookies(response, sessionCookies(session, url, secondsRemaining(session.expires_at) || SESSION_TTL_SECONDS))
}

async function handleLogin(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed()

  const csrf = await csrfGuard(env.DB, request)
  if (csrf instanceof Response) return csrf

  const body = (await request.json().catch(() => null)) as {
    email?: unknown
    password?: unknown
    remember?: unknown
  } | null
  if (!body || typeof body.email !== 'string' || typeof body.password !== 'string' || !body.email || !body.password) {
    return validationError('email', 'The email and password fields are required.')
  }

  const email = body.email.trim().toLowerCase()
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const limits = await Promise.all([
    consumeRateLimit(env.DB, `login:ip:${ip}`, 10, 60),
    consumeRateLimit(env.DB, `login:email:${email}`, 10, 60),
  ])
  const blocked = limits.find((limit) => !limit.allowed)
  if (blocked) return rateLimited(blocked.retryAfterSeconds)

  const user = await findUserByEmail(env.DB, email)
  const passwordOk = user ? await verifyPassword(body.password, user.password) : false

  if (!user || !passwordOk) {
    await audit(env.DB, request, 'auth.failed', `Failed login attempt for ${email}`, user?.id ?? null)
    return validationError('email', 'The provided credentials are incorrect.')
  }

  if (user.status !== 'active') {
    return validationError('email', 'This account is not active. Contact support.')
  }

  if (user.two_factor_enabled === 1) {
    await audit(env.DB, request, 'auth.2fa_challenge', 'Two-factor challenge blocked by staging slice', user.id)
    return json(
      { message: 'Two-factor authentication is not available in the staging auth slice.' },
      501,
    )
  }

  const ttl = body.remember === true ? REMEMBER_TTL_SECONDS : SESSION_TTL_SECONDS
  const session = await createSession(env.DB, user.id, request, ttl)
  await deleteSession(env.DB, csrf.session.id)
  await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?')
    .bind(new Date().toISOString(), user.id)
    .run()
  await audit(env.DB, request, 'auth.login', 'User signed in', user.id)

  const permissions = await permissionSlugs(env.DB, user)
  const response = json({ user: toUserPayload(user, permissions) })
  return withCookies(response, sessionCookies(session, url, ttl))
}

async function handleMe(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed()

  const session = await readSession(env.DB, request)
  if (!session || !session.user_id) return unauthorised()

  const user = await findUserById(env.DB, session.user_id)
  if (!user || user.status !== 'active') return unauthorised()

  const permissions = await permissionSlugs(env.DB, user)
  return json({
    user: toUserPayload(user, permissions),
    unread_notifications: 0,
    regulatory: {
      status: 'unapproved',
      live_lending_enabled: false,
    },
  })
}

async function handleLogout(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed()

  const csrf = await csrfGuard(env.DB, request)
  if (csrf instanceof Response) return csrf

  if (csrf.session.user_id) {
    await audit(env.DB, request, 'auth.logout', 'User signed out', csrf.session.user_id)
  }
  await deleteSession(env.DB, csrf.session.id)
  return withCookies(json({ message: 'Signed out.' }), clearedCookies(url))
}

function serviceInfo(env: Env) {
  return {
    service: 'budget-s-api',
    status: 'auth-vertical-slice',
    version: env.SERVICE_VERSION ?? 'unknown',
    environment: env.ENVIRONMENT ?? 'unknown',
    migrated: false,
    note: 'Auth slice for staging. No financial endpoints, customer data or production resources are deployed.',
    endpoints: [
      '/health',
      '/api/health',
      '/api/migration/status',
      '/sanctum/csrf-cookie',
      '/api/csrf-token',
      '/api/auth/login',
      '/api/auth/me',
      '/api/auth/logout',
    ],
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health' || url.pathname === '/api/health') {
      if (request.method !== 'GET') return methodNotAllowed()
      return json({
        status: 'ok',
        service: 'budget-s-api',
        environment: env.ENVIRONMENT ?? 'unknown',
        version: env.SERVICE_VERSION ?? 'unknown',
        timestamp: new Date().toISOString(),
      })
    }

    if (url.pathname === '/api/migration/status') {
      if (request.method !== 'GET') return methodNotAllowed()
      return json({
        ...serviceInfo(env),
        phases: {
          phase0: 'complete',
          phase1: 'infrastructure-skeleton',
          phase2: 'd1-technical-gate-passed',
          phase3: 'auth-vertical-slice',
        },
        database: {
          d1Approved: false,
          authSlice: true,
          reason:
            'D1 financial writes remain unapproved pending module parity, security review and staging load evidence.',
        },
        production: {
          deployed: false,
          note: 'This Worker is a staging auth slice. No financial data or production routes.',
        },
      })
    }

    if (url.pathname === '/sanctum/csrf-cookie') {
      if (!originAllowed(request, url, env.ALLOWED_ORIGINS)) return forbiddenOrigin()
      return handleCsrf(request, env, url)
    }

    if (url.pathname === '/api/csrf-token') {
      if (!originAllowed(request, url, env.ALLOWED_ORIGINS)) return forbiddenOrigin()
      if (request.method !== 'GET') return methodNotAllowed()
      const { session, created } = await ensureCsrfSession(env.DB, request)
      const response = new Response(JSON.stringify({ token: session.csrf_token }), {
        status: 200,
        headers: JSON_HEADERS,
      })
      if (!created) return response
      return withCookies(
        response,
        sessionCookies(session, url, secondsRemaining(session.expires_at) || SESSION_TTL_SECONDS),
      )
    }

    if (url.pathname === '/api/auth/login' || url.pathname === '/api/auth/logout') {
      if (!originAllowed(request, url, env.ALLOWED_ORIGINS)) return forbiddenOrigin()
    }

    if (url.pathname === '/api/auth/login') return handleLogin(request, env, url)
    if (url.pathname === '/api/auth/me' || url.pathname === '/api/user') return handleMe(request, env)
    if (url.pathname === '/api/auth/logout') return handleLogout(request, env, url)

    if (url.pathname === '/') return json(serviceInfo(env))

    return json({ message: 'Not found.' }, 404)
  },
}
