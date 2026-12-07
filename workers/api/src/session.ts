import { parseCookies } from './http'

export const SESSION_COOKIE = 'budget-s-session'
export const CSRF_COOKIE = 'XSRF-TOKEN'
export const SESSION_TTL_SECONDS = 2 * 60 * 60
export const REMEMBER_TTL_SECONDS = 30 * 24 * 60 * 60

export interface SessionRow {
  id: string
  user_id: number | null
  csrf_token: string
  created_at: string
  last_seen_at: string
  expires_at: string
}

export interface UserRow {
  id: number
  name: string
  email: string
  phone: string | null
  status: string
  email_verified_at: string | null
  two_factor_enabled: number
  role_id: number | null
  branch_id: number | null
  created_at: string
  role_slug: string | null
  role_name: string | null
  branch_name: string | null
  branch_code: string | null
  customer_id: number | null
  customer_reference: string | null
  customer_first_name: string | null
  customer_last_name: string | null
  customer_phone: string | null
  customer_kyc_status: string | null
  customer_phone_verified_at: string | null
  customer_onboarding_step: string | null
}

export interface UserPayload {
  id: number
  name: string
  email: string
  phone: string | null
  status: string
  email_verified_at: string | null
  two_factor_enabled: boolean
  role: { id: number; slug: string; name: string } | null
  permissions: string[]
  is_admin: boolean
  branch: { id: number; name: string; code: string } | null
  customer: {
    id: number
    reference: string
    full_name: string
    phone: string | null
    kyc_status: string
    phone_verified_at: string | null
    onboarding_step: string | null
  } | null
  created_at: string
}

export function randomToken(bytes = 32): string {
  const buffer = crypto.getRandomValues(new Uint8Array(bytes))
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function nowIso(): string {
  return new Date().toISOString()
}

function expiryIso(ttlSeconds: number): string {
  return new Date(Date.now() + ttlSeconds * 1000).toISOString()
}

export function sessionFromRequest(request: Request): { id: string; csrfToken: string } | null {
  const cookies = parseCookies(request.headers.get('cookie'))
  const id = cookies[SESSION_COOKIE]
  if (!id || id.length > 128) return null
  return { id, csrfToken: cookies[CSRF_COOKIE] ?? '' }
}

export async function readSession(db: D1Database, request: Request): Promise<SessionRow | null> {
  const cookie = sessionFromRequest(request)
  if (!cookie) return null
  const session = await db.prepare('SELECT * FROM sessions WHERE id = ?').bind(cookie.id).first<SessionRow>()
  if (!session) return null
  if (session.expires_at <= nowIso()) {
    await db.prepare('DELETE FROM sessions WHERE id = ?').bind(session.id).run()
    return null
  }
  return session
}

export async function createSession(
  db: D1Database,
  userId: number | null,
  request: Request,
  ttlSeconds = SESSION_TTL_SECONDS,
): Promise<SessionRow> {
  const id = randomToken(32)
  const csrfToken = randomToken(20)
  const timestamp = nowIso()
  const expiresAt = expiryIso(ttlSeconds)
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(timestamp),
    db.prepare(
      `INSERT INTO sessions (id, user_id, csrf_token, ip, user_agent, created_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id,
      userId,
      csrfToken,
      request.headers.get('cf-connecting-ip') ?? null,
      (request.headers.get('user-agent') ?? '').slice(0, 500) || null,
      timestamp,
      timestamp,
      expiresAt,
    ),
  ])
  return {
    id,
    user_id: userId,
    csrf_token: csrfToken,
    created_at: timestamp,
    last_seen_at: timestamp,
    expires_at: expiresAt,
  }
}

export async function deleteSession(db: D1Database, sessionId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionId).run()
}

export async function findUserByEmail(db: D1Database, email: string): Promise<(UserRow & { password: string }) | null> {
  return db.prepare(`${USER_SELECT} WHERE lower(u.email) = ?`).bind(email.trim().toLowerCase()).first<UserRow & { password: string }>()
}

export async function findUserById(db: D1Database, id: number): Promise<UserRow | null> {
  return db.prepare(`${USER_SELECT} WHERE u.id = ?`).bind(id).first<UserRow>()
}

const USER_SELECT = `
  SELECT
    u.id, u.name, u.email, u.phone, u.password, u.status, u.email_verified_at, u.two_factor_enabled,
    u.role_id, u.branch_id, u.created_at,
    r.slug AS role_slug, r.name AS role_name,
    b.name AS branch_name, b.code AS branch_code,
    c.id AS customer_id, c.reference AS customer_reference,
    c.first_name AS customer_first_name, c.last_name AS customer_last_name,
    c.phone AS customer_phone, c.kyc_status AS customer_kyc_status,
    c.phone_verified_at AS customer_phone_verified_at,
    c.onboarding_step AS customer_onboarding_step
  FROM users u
  LEFT JOIN roles r ON r.id = u.role_id
  LEFT JOIN branches b ON b.id = u.branch_id
  LEFT JOIN customers c ON c.user_id = u.id
`

export async function permissionSlugs(db: D1Database, user: UserRow): Promise<string[]> {
  if (user.role_slug === 'super_admin') {
    const rows = await db.prepare('SELECT slug FROM permissions ORDER BY slug').all<{ slug: string }>()
    return (rows.results ?? []).map((row) => row.slug)
  }
  if (!user.role_id) return []
  const rows = await db
    .prepare(
      `SELECT p.slug
       FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
       WHERE rp.role_id = ?
       ORDER BY p.slug`,
    )
    .bind(user.role_id)
    .all<{ slug: string }>()
  return (rows.results ?? []).map((row) => row.slug)
}

export function toUserPayload(user: UserRow, permissions: string[]): UserPayload {
  const isCustomer = (user.role_slug ?? 'customer') === 'customer'
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    email_verified_at: user.email_verified_at,
    two_factor_enabled: user.two_factor_enabled === 1,
    role: user.role_id && user.role_slug && user.role_name
      ? { id: user.role_id, slug: user.role_slug, name: user.role_name }
      : null,
    permissions,
    is_admin: !isCustomer && permissions.includes('dashboard.view'),
    branch: user.branch_id && user.branch_name && user.branch_code
      ? { id: user.branch_id, name: user.branch_name, code: user.branch_code }
      : null,
    customer: user.customer_id
      ? {
          id: user.customer_id,
          reference: user.customer_reference ?? '',
          full_name: `${user.customer_first_name ?? ''} ${user.customer_last_name ?? ''}`.trim(),
          phone: user.customer_phone,
          kyc_status: user.customer_kyc_status ?? 'unverified',
          phone_verified_at: user.customer_phone_verified_at,
          onboarding_step: user.customer_onboarding_step,
        }
      : null,
    created_at: user.created_at,
  }
}
