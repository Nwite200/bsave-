import type { Env } from '../http'
import { json } from '../http'
import { findSession } from '../auth/session'
import { loadUser } from '../auth/users'

function present(row: any): Record<string, unknown> {
  let data = row.data
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { data = null }
  }
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: data ?? null,
    channel: row.channel,
    read_at: row.read_at,
    created_at: row.created_at,
  }
}

export async function index(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user) return json({ message: 'Unauthenticated.' }, 401, request)
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(50, Math.max(5, Number(url.searchParams.get('per_page') ?? 20)))
  const unreadOnly = ['1', 'true'].includes(String(url.searchParams.get('unread') ?? '').toLowerCase())
  const where = unreadOnly ? 'user_id = ? AND read_at IS NULL' : 'user_id = ?'
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM notifications WHERE ${where}`).bind(user.id).first()
  const unread: any = await env.DB.prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL').bind(user.id).first()
  const rows = await env.DB.prepare(`SELECT * FROM notifications WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .bind(user.id, perPage, (page - 1) * perPage).all()
  return json({
    data: {
      current_page: page,
      last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)),
      per_page: perPage,
      total: Number(total?.count ?? 0),
      data: (rows.results ?? []).map(present),
    },
    unread: Number(unread?.count ?? 0),
  }, 200, request)
}

export async function read(env: Env, request: Request, id: string): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const row: any = await env.DB.prepare('SELECT * FROM notifications WHERE id = ? AND user_id = ?').bind(id, session.user_id).first()
  if (!row) return json({ message: 'Notification not found.' }, 404, request)
  if (!row.read_at) {
    await env.DB.prepare('UPDATE notifications SET read_at = ?, updated_at = ? WHERE id = ?').bind(new Date().toISOString(), new Date().toISOString(), row.id).run()
  }
  return json({ message: 'Notification marked as read.' }, 200, request)
}

export async function readAll(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const now = new Date().toISOString()
  await env.DB.prepare('UPDATE notifications SET read_at = ?, updated_at = ? WHERE user_id = ? AND read_at IS NULL')
    .bind(now, now, session.user_id).run()
  return json({ message: 'All notifications marked as read.' }, 200, request)
}
