import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid, findSession } from '../auth/session'
import { isAdminUser, loadUser } from '../auth/users'
import { customerBankingContext } from './banking'

function present(row: any): Record<string, unknown> {
  return {
    id: row.id,
    reference: row.reference,
    category: row.category,
    subject: row.subject,
    description: row.description,
    status: row.status,
    priority: row.priority,
    resolution: row.resolution,
    resolved_at: row.resolved_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function complaints(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(50, Math.max(5, Number(url.searchParams.get('per_page') ?? 15)))
  const total: any = await env.DB.prepare('SELECT COUNT(*) AS count FROM complaints WHERE customer_id = ?').bind(ctx.customer.id).first()
  const rows = await env.DB.prepare('SELECT * FROM complaints WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .bind(ctx.customer.id, perPage, (page - 1) * perPage).all()
  return json({
    data: {
      current_page: page,
      last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)),
      per_page: perPage,
      total: Number(total?.count ?? 0),
      data: (rows.results ?? []).map(present),
    },
  }, 200, request)
}

export async function storeComplaint(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await request.json().catch(() => ({})) as Record<string, any>
  const errors: Record<string, string[]> = {}
  if (!payload.category || String(payload.category).trim().length < 2) errors.category = ['Choose a category.']
  if (!payload.subject || String(payload.subject).trim().length < 2) errors.subject = ['Enter a subject.']
  if (!payload.description || String(payload.description).trim().length < 20) errors.description = ['Describe the issue in at least 20 characters.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const now = new Date().toISOString()
  const reference = `CMP-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const row: any = await env.DB.prepare(`
    INSERT INTO complaints (reference, customer_id, name, email, phone, category, subject, description, status, priority, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', 'normal', ?, ?) RETURNING *
  `).bind(
    reference, ctx.customer.id,
    [ctx.customer.first_name, ctx.customer.middle_name, ctx.customer.last_name].filter(Boolean).join(' '),
    ctx.customer.email ?? String(ctx.user.email ?? ''), ctx.customer.phone ?? null,
    String(payload.category).slice(0, 60), String(payload.subject).slice(0, 160), String(payload.description).slice(0, 5000), now, now,
  ).first()
  await env.DB.prepare(
    'INSERT INTO worker_audit_logs (id, user_id, action, description, ip, user_agent, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(crypto.randomUUID(), ctx.user.id, 'complaint.created', `Complaint ${reference} logged`, clientIp(request), '', JSON.stringify({ reference }), now).run()
  return json({ message: 'Complaint logged. Keep your reference for follow-up.', data: present(row) }, 201, request)
}

export async function adminSupport(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user) || !(user.permissions ?? []).includes('support.view')) return json({ message: 'Forbidden.' }, 403, request)
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(100, Math.max(5, Number(url.searchParams.get('per_page') ?? 25)))
  const status = url.searchParams.get('status')
  const where = status ? 'WHERE x.status = ?' : ''
  const bindings = status ? [status] : []
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM complaints x ${where}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT x.*, c.reference AS customer_reference FROM complaints x
    LEFT JOIN customers c ON c.id = x.customer_id ${where} ORDER BY x.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, (page - 1) * perPage).all()
  return json({
    data: {
      current_page: page,
      last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)),
      per_page: perPage,
      total: Number(total?.count ?? 0),
      data: (rows.results ?? []).map((row: any) => ({ ...present(row), customer_reference: row.customer_reference })),
    },
  }, 200, request)
}

export async function updateComplaint(env: Env, request: Request, id: string): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user) || !(user.permissions ?? []).includes('support.manage')) return json({ message: 'Forbidden.' }, 403, request)
  if (!(await authenticatedCsrfValid(request, session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await request.json().catch(() => ({})) as Record<string, any>
  const status = String(payload.status ?? '')
  if (!['open', 'in_progress', 'resolved', 'closed'].includes(status)) return validationError(request, { status: ['Choose open, in_progress, resolved or closed.'] })
  const row: any = await env.DB.prepare('SELECT * FROM complaints WHERE id = ?').bind(Number(id)).first()
  if (!row) return json({ message: 'Complaint not found.' }, 404, request)
  const now = new Date().toISOString()
  const resolved = ['resolved', 'closed'].includes(status)
  const updated = await env.DB.prepare(`
    UPDATE complaints SET status = ?, priority = ?, resolution = ?, resolved_by = ?, resolved_at = ?, updated_at = ?
    WHERE id = ? RETURNING *
  `).bind(
    status, ['low', 'normal', 'high', 'urgent'].includes(payload.priority) ? payload.priority : row.priority,
    payload.resolution ? String(payload.resolution).slice(0, 5000) : row.resolution,
    resolved ? user.id : row.resolved_by, resolved ? now : row.resolved_at, now, row.id,
  ).first()
  await env.DB.prepare(
    'INSERT INTO worker_audit_logs (id, user_id, action, description, ip, user_agent, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(crypto.randomUUID(), user.id, 'complaint.updated', `Complaint ${row.reference} set to ${status}`, clientIp(request), '', JSON.stringify({ reference: row.reference, status }), now).run()
  return json({ message: 'Complaint updated.', data: present(updated) }, 200, request)
}
