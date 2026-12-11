import type { Env } from '../http'
import { parseCookies, secureCookie, expiredCookie } from '../http'
import { randomToken, sha256Hex } from './crypto'

export const SESSION_COOKIE = 'bsave_session'
export const CSRF_COOKIE = 'XSRF-TOKEN'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

export interface WorkerSession {
  id: string
  user_id: number
  token_hash: string
  csrf_hash: string
  expires_at: string
  revoked_at?: string | null
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let result = 0
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return result === 0
}

export async function createSession(env: Env, userId: number, request: Request) {
  const token = randomToken(32)
  const csrf = randomToken(24)
  const tokenHash = await sha256Hex(token)
  const csrfHash = await sha256Hex(csrf)
  const id = crypto.randomUUID()
  const now = new Date()
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000)

  await env.DB.prepare(
    'INSERT INTO worker_sessions (id, user_id, token_hash, csrf_hash, ip, user_agent, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    id, userId, tokenHash, csrfHash,
    request.headers.get('cf-connecting-ip') ?? null,
    (request.headers.get('user-agent') ?? '').slice(0, 500),
    expires.toISOString(), now.toISOString(), now.toISOString(),
  ).run()

  return { token, csrf, expiresAt: expires.toISOString() }
}

export async function findSession(env: Env, request: Request): Promise<WorkerSession | null> {
  const token = parseCookies(request)[SESSION_COOKIE]
  if (!token) return null
  const tokenHash = await sha256Hex(token)
  const session = await env.DB.prepare(
    'SELECT * FROM worker_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?',
  ).bind(tokenHash, new Date().toISOString()).first() as WorkerSession | null
  return session ?? null
}

export async function revokeSession(env: Env, session: WorkerSession | null): Promise<void> {
  if (!session) return
  await env.DB.prepare('UPDATE worker_sessions SET revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), session.id).run()
}

export function sessionCookies(token: string, csrf: string, request: Request): string[] {
  return [
    secureCookie(SESSION_COOKIE, token, request, { maxAge: SESSION_TTL_SECONDS, httpOnly: true }),
    secureCookie(CSRF_COOKIE, csrf, request, { maxAge: SESSION_TTL_SECONDS, httpOnly: false }),
  ]
}

export function clearSessionCookies(request: Request): string[] {
  return [expiredCookie(SESSION_COOKIE, request), expiredCookie(CSRF_COOKIE, request)]
}

export function csrfCookieToken(request: Request): string[] {
  const csrf = randomToken(24)
  return [secureCookie(CSRF_COOKIE, csrf, request, { maxAge: SESSION_TTL_SECONDS, httpOnly: false })]
}

export function preAuthCsrfValid(request: Request): boolean {
  const header = request.headers.get('x-xsrf-token') ?? ''
  const cookie = parseCookies(request)[CSRF_COOKIE] ?? ''
  return Boolean(header && cookie && safeEqual(header, cookie))
}

export async function authenticatedCsrfValid(request: Request, session: WorkerSession): Promise<boolean> {
  const header = request.headers.get('x-xsrf-token') ?? ''
  if (!header) return false
  const hash = await sha256Hex(header)
  return safeEqual(hash, session.csrf_hash)
}
