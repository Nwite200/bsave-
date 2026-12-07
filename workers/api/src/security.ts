import { json } from './http'

export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
}

/**
 * Fixed-window counter in D1. Workers isolates are not a durable place for
 * rate-limit state, so the counter must live in the database.
 */
export async function consumeRateLimit(
  db: D1Database,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Math.floor(Date.now() / 1000)
  const windowStart = now - (now % windowSeconds)
  const retryAfterSeconds = windowStart + windowSeconds - now
  await db.batch([
    db.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(windowStart - 3600),
    db.prepare(
      `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1`,
    ).bind(bucket, windowStart),
  ])
  const row = await db
    .prepare('SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?')
    .bind(bucket, windowStart)
    .first<{ count: number }>()
  return { allowed: (row?.count ?? 0) <= limit, retryAfterSeconds }
}

export function rateLimited(retryAfterSeconds: number): Response {
  return new Response(JSON.stringify({ message: 'Too many attempts. Try again shortly.' }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': String(Math.max(1, retryAfterSeconds)),
    },
  })
}

export function originAllowed(request: Request, url: URL, configured: string | undefined): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return true
  if (origin === url.origin) return true
  if (!configured) return false
  return configured
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .includes(origin)
}

export function forbiddenOrigin(): Response {
  return json({ message: 'Request origin is not allowed.' }, 403)
}

export async function audit(
  db: D1Database,
  request: Request,
  action: string,
  description: string | null,
  userId: number | null,
): Promise<void> {
  try {
    await db.prepare(
      `INSERT INTO audit_logs (user_id, action, description, ip, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(
      userId,
      action,
      description,
      request.headers.get('cf-connecting-ip') ?? null,
      (request.headers.get('user-agent') ?? '').slice(0, 500) || null,
      new Date().toISOString(),
    ).run()
  } catch {
    // Audit failures must not break authentication.
  }
}
