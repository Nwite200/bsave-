import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid, findSession } from '../auth/session'
import { isAdminUser, loadUser } from '../auth/users'
import { customerBankingContext } from './banking'

const MAX_BYTES = 10 * 1024 * 1024
const ALLOWED = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])

function presentDocument(row: any): Record<string, unknown> {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    original_name: row.original_name,
    mime_type: row.mime_type,
    size: Number(row.size ?? 0),
    status: row.status,
    review_notes: row.review_notes,
    reviewed_at: row.reviewed_at,
    created_at: row.created_at,
  }
}

async function safeName(value: string): Promise<string> {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 120) || 'document'
}

export async function listDocuments(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(
    'SELECT * FROM customer_documents WHERE customer_id = ? ORDER BY id DESC',
  ).bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentDocument) }, 200, request)
}

export async function uploadDocument(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return validationError(request, { file: ['Upload a document using multipart form data.'] })
  }
  const file = form.get('file')
  if (!(file instanceof File)) return validationError(request, { file: ['Choose a file to upload.'] })
  if (file.size <= 0 || file.size > MAX_BYTES) return validationError(request, { file: ['The document must be between 1 byte and 10 MB.'] })
  if (!ALLOWED.has(file.type)) return validationError(request, { file: ['Upload a PDF, JPEG, PNG or WebP document.'] })
  const type = String(form.get('type') ?? 'other').slice(0, 40)
  const title = form.get('title') ? String(form.get('title')).slice(0, 150) : null
  const key = `customers/${ctx.customer.id}/documents/${crypto.randomUUID()}-${await safeName(file.name)}`
  await env.DOCUMENTS.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { customer_id: String(ctx.customer.id), original_name: file.name.slice(0, 200) },
  })
  const now = new Date().toISOString()
  const row: any = await env.DB.prepare(`
    INSERT INTO customer_documents (customer_id, type, title, path, original_name, mime_type, size, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?) RETURNING *
  `).bind(ctx.customer.id, type, title, key, file.name.slice(0, 200), file.type, file.size, now, now).first()
  await env.DB.prepare(
    'INSERT INTO worker_audit_logs (id, user_id, action, description, ip, user_agent, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(crypto.randomUUID(), ctx.user.id, 'document.uploaded', `Document ${row.id} uploaded`, clientIp(request), '', JSON.stringify({ document_id: row.id }), now).run()
  return json({ message: 'Document uploaded.', data: presentDocument(row) }, 201, request)
}

export async function downloadOwn(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM customer_documents WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Document not found.' }, 404, request)
  return streamDocument(env, request, row)
}

export async function downloadAdmin(env: Env, request: Request, id: string): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user) || !(user.permissions ?? []).includes('kyc.view')) return json({ message: 'Forbidden.' }, 403, request)
  const row: any = await env.DB.prepare('SELECT * FROM customer_documents WHERE id = ?').bind(Number(id)).first()
  if (!row) return json({ message: 'Document not found.' }, 404, request)
  return streamDocument(env, request, row)
}

async function streamDocument(env: Env, request: Request, row: any): Promise<Response> {
  const object = await env.DOCUMENTS.get(row.path)
  if (!object) return json({ message: 'Document file is missing from storage.' }, 404, request)
  const headers = new Headers()
  headers.set('content-type', row.mime_type || object.httpMetadata?.contentType || 'application/octet-stream')
  headers.set('content-length', String(object.size))
  headers.set('cache-control', 'private, no-store')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('content-disposition', `attachment; filename="${String(row.original_name).replace(/["\\\r\n]/g, '_')}"`)
  return new Response(object.body, { status: 200, headers })
}

export async function reviewDocument(env: Env, request: Request, id: string): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user) || !(user.permissions ?? []).includes('kyc.review')) return json({ message: 'Forbidden.' }, 403, request)
  if (!(await authenticatedCsrfValid(request, session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await request.json().catch(() => ({})) as Record<string, any>
  const status = String(payload.status ?? '')
  if (!['approved', 'rejected'].includes(status)) return validationError(request, { status: ['Choose approved or rejected.'] })
  if (status === 'rejected' && String(payload.notes ?? '').trim().length < 5) return validationError(request, { notes: ['Add a short rejection reason.'] })
  const row: any = await env.DB.prepare('SELECT * FROM customer_documents WHERE id = ?').bind(Number(id)).first()
  if (!row) return json({ message: 'Document not found.' }, 404, request)
  const now = new Date().toISOString()
  const updated = await env.DB.prepare(`
    UPDATE customer_documents SET status = ?, reviewed_by = ?, review_notes = ?, reviewed_at = ?, updated_at = ?
    WHERE id = ? RETURNING *
  `).bind(status, user.id, payload.notes ? String(payload.notes).slice(0, 1000) : null, now, now, row.id).first()
  await env.DB.prepare(
    'INSERT INTO worker_audit_logs (id, user_id, action, description, ip, user_agent, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(crypto.randomUUID(), user.id, `document.${status}`, `Document ${row.id} ${status}`, clientIp(request), '', JSON.stringify({ document_id: row.id }), now).run()
  return json({ message: `Document ${status}.`, data: presentDocument(updated) }, 200, request)
}
