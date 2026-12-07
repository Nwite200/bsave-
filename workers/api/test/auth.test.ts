import { beforeEach, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import worker, { type Env } from '../src/index'
import { hashPassword } from '../src/password'

const BASE = 'https://api.example.test'
const ORIGIN = BASE
const PASSWORD = 'BudgetS!Demo2026'

interface SeedOptions {
  email?: string
  password?: string
  roleId?: number
  status?: 'active' | 'suspended' | 'pending' | 'closed'
  twoFactor?: boolean
  customer?: boolean
}

async function seedUser(options: SeedOptions = {}): Promise<number> {
  const email = (options.email ?? 'customer@budgets.ng').toLowerCase()
  const password = await hashPassword(options.password ?? PASSWORD)
  const now = new Date().toISOString()
  const inserted = await env.DB.prepare(
    `INSERT INTO users (name, email, phone, password, role_id, branch_id, status, email_verified_at, two_factor_enabled, created_at)
     VALUES ('Adaeze Okafor', ?, '+2348040000001', ?, ?, 1, ?, ?, ?, ?)`,
  )
    .bind(email, password, options.roleId ?? 1, options.status ?? 'active', now, options.twoFactor ? 1 : 0, now)
    .run()
  const userId = Number(inserted.meta.last_row_id)
  if (options.customer !== false) {
    await env.DB.prepare(
      `INSERT INTO customers (user_id, reference, first_name, last_name, phone, email, kyc_status, onboarding_step, created_at)
       VALUES (?, 'BSC-000001', 'Adaeze', 'Okafor', '+2348040000001', ?, 'unverified', 'profile', ?)`,
    ).bind(userId, email, now).run()
  }
  return userId
}

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return worker.fetch(new Request(`${BASE}${path}`, init), env as unknown as Env)
}

function setCookies(response: Response): string[] {
  return response.headers.getSetCookie()
}

function cookieHeader(cookies: string[]): string {
  return cookies.map((cookie) => cookie.split(';')[0]).join('; ')
}

function csrfToken(cookies: string[]): string {
  const cookie = cookies.find((entry) => entry.startsWith('XSRF-TOKEN='))
  if (!cookie) throw new Error('XSRF cookie missing')
  return decodeURIComponent(cookie.split(';')[0].slice('XSRF-TOKEN='.length))
}

async function csrfHandshake(): Promise<{ cookies: string[]; token: string }> {
  const response = await call('/sanctum/csrf-cookie')
  expect(response.status).toBe(204)
  const cookies = setCookies(response)
  return { cookies, token: csrfToken(cookies) }
}

function loginRequest(body: unknown, cookies: string[], token: string): Promise<Response> {
  return call('/api/auth/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      cookie: cookieHeader(cookies),
      'x-xsrf-token': token,
    },
    body: JSON.stringify(body),
  })
}

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions'),
    env.DB.prepare('DELETE FROM rate_limits'),
    env.DB.prepare('DELETE FROM audit_logs'),
    env.DB.prepare('DELETE FROM customers'),
    env.DB.prepare('DELETE FROM users'),
  ])
})

describe('Phase 3 auth vertical slice', () => {
  it('issues a session-bound CSRF cookie and token', async () => {
    const response = await call('/sanctum/csrf-cookie')
    expect(response.status).toBe(204)
    const cookies = setCookies(response)
    expect(cookies.some((cookie) => cookie.startsWith('budget-s-session='))).toBe(true)
    expect(cookies.some((cookie) => cookie.startsWith('XSRF-TOKEN='))).toBe(true)
    expect(cookies.join(';')).toMatch(/HttpOnly/)
    expect(csrfToken(cookies)).toHaveLength(40)

    const tokenResponse = await call('/api/csrf-token', { headers: { cookie: cookieHeader(cookies) } })
    expect(tokenResponse.status).toBe(200)
    const body = await tokenResponse.json() as { token: string }
    expect(body.token).toBe(csrfToken(cookies))
  })

  it('rejects login without a CSRF token', async () => {
    const response = await call('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email: 'customer@budgets.ng', password: PASSWORD }),
    })
    expect(response.status).toBe(419)
  })

  it('rejects a mismatched CSRF token', async () => {
    await seedUser()
    const { cookies } = await csrfHandshake()
    const response = await loginRequest(
      { email: 'customer@budgets.ng', password: PASSWORD },
      cookies,
      'not-the-token',
    )
    expect(response.status).toBe(419)
  })

  it('rejects an unapproved origin', async () => {
    const response = await call('/sanctum/csrf-cookie', { headers: { origin: 'https://evil.example' } })
    expect(response.status).toBe(403)
  })

  it('logs in, returns the Laravel user payload, restores the session and logs out', async () => {
    await seedUser()
    const { cookies, token } = await csrfHandshake()

    const login = await loginRequest({ email: 'Customer@Budgets.ng', password: PASSWORD }, cookies, token)
    expect(login.status).toBe(200)
    const loginBody = await login.json() as {
      user: {
        email: string
        name: string
        role: { slug: string }
        permissions: string[]
        is_admin: boolean
        customer: { reference: string; full_name: string }
      }
    }
    expect(loginBody.user.email).toBe('customer@budgets.ng')
    expect(loginBody.user.name).toBe('Adaeze Okafor')
    expect(loginBody.user.role.slug).toBe('customer')
    expect(loginBody.user.is_admin).toBe(false)
    expect(loginBody.user.permissions).toEqual([])
    expect(loginBody.user.customer).toMatchObject({ reference: 'BSC-000001', full_name: 'Adaeze Okafor' })

    const rotated = setCookies(login)
    expect(rotated.some((cookie) => cookie.startsWith('budget-s-session='))).toBe(true)
    const sessionCookies = rotated
    const sessionToken = csrfToken(sessionCookies)

    const me = await call('/api/auth/me', { headers: { cookie: cookieHeader(sessionCookies) } })
    expect(me.status).toBe(200)
    const meBody = await me.json() as { user: { email: string }; unread_notifications: number; regulatory: { live_lending_enabled: boolean } }
    expect(meBody.user.email).toBe('customer@budgets.ng')
    expect(meBody.unread_notifications).toBe(0)
    expect(meBody.regulatory.live_lending_enabled).toBe(false)

    const logout = await call('/api/auth/logout', {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        cookie: cookieHeader(sessionCookies),
        'x-xsrf-token': sessionToken,
      },
    })
    expect(logout.status).toBe(200)

    const after = await call('/api/auth/me', { headers: { cookie: cookieHeader(sessionCookies) } })
    expect(after.status).toBe(401)
  })

  it('does not log out on a mismatched CSRF token', async () => {
    await seedUser()
    const { cookies, token } = await csrfHandshake()
    const login = await loginRequest({ email: 'customer@budgets.ng', password: PASSWORD }, cookies, token)
    const sessionCookies = setCookies(login)
    const sessionToken = csrfToken(sessionCookies)

    const logout = await call('/api/auth/logout', {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        cookie: cookieHeader(sessionCookies),
        'x-xsrf-token': 'wrong',
      },
    })
    expect(logout.status).toBe(419)

    const me = await call('/api/auth/me', { headers: { cookie: cookieHeader(sessionCookies) } })
    expect(me.status).toBe(200)
    expect(sessionToken).toHaveLength(40)
  })

  it('rejects bad credentials and records an audit entry', async () => {
    await seedUser()
    const { cookies, token } = await csrfHandshake()
    const response = await loginRequest({ email: 'customer@budgets.ng', password: 'wrong-password' }, cookies, token)
    expect(response.status).toBe(422)
    const body = await response.json() as { errors: { email: string[] } }
    expect(body.errors.email[0]).toMatch(/credentials are incorrect/i)

    const audit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'auth.failed'").first<{ count: number }>()
    expect(audit?.count).toBe(1)
  })

  it('rejects suspended accounts', async () => {
    await seedUser({ status: 'suspended' })
    const { cookies, token } = await csrfHandshake()
    const response = await loginRequest({ email: 'customer@budgets.ng', password: PASSWORD }, cookies, token)
    expect(response.status).toBe(422)
    const body = await response.json() as { errors: { email: string[] } }
    expect(body.errors.email[0]).toMatch(/not active/i)
  })

  it('refuses two-factor accounts instead of bypassing them', async () => {
    await seedUser({ twoFactor: true })
    const { cookies, token } = await csrfHandshake()
    const response = await loginRequest({ email: 'customer@budgets.ng', password: PASSWORD }, cookies, token)
    expect(response.status).toBe(501)
  })

  it('throttles repeated login attempts', async () => {
    const { cookies, token } = await csrfHandshake()
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await loginRequest({ email: 'missing@budgets.ng', password: 'nope' }, cookies, token)
      expect(response.status).toBe(422)
    }
    const blocked = await loginRequest({ email: 'missing@budgets.ng', password: 'nope' }, cookies, token)
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('retry-after')).toBeTruthy()
  })
})
