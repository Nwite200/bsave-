import type { Env } from '../http'
import { clientIp, isEmail, json, normalisePhone, rateLimit, validationError } from '../http'
import { publicQuote } from './loans'

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const value = await request.json()
    return value && typeof value === 'object' ? value as Record<string, any> : {}
  } catch {
    return {}
  }
}

export async function contact(env: Env, request: Request): Promise<Response> {
  if (!(await rateLimit(env, `public-contact:${clientIp(request)}`, 10, 60))) {
    return json({ message: 'Too many messages. Try again shortly.' }, 429, request)
  }
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.name || String(payload.name).trim().length < 2) errors.name = ['Enter your name.']
  if (!isEmail(payload.email)) errors.email = ['Enter a valid email address.']
  if (!payload.subject || String(payload.subject).trim().length < 2) errors.subject = ['Enter a subject.']
  if (!payload.message || String(payload.message).trim().length < 10) errors.message = ['Enter a message of at least 10 characters.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const now = new Date().toISOString()
  const row: any = await env.DB.prepare(`
    INSERT INTO contact_messages (name, email, phone, subject, message, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'new', ?, ?) RETURNING *
  `).bind(
    String(payload.name).trim().slice(0, 120), String(payload.email).trim().toLowerCase().slice(0, 150),
    payload.phone ? normalisePhone(String(payload.phone)) : null,
    String(payload.subject).trim().slice(0, 160), String(payload.message).trim().slice(0, 5000), now, now,
  ).first()
  return json({ message: 'Message received. Our team will respond shortly.', data: { id: row.id, status: row.status } }, 201, request)
}

export async function complaint(env: Env, request: Request): Promise<Response> {
  if (!(await rateLimit(env, `public-complaint:${clientIp(request)}`, 5, 60))) {
    return json({ message: 'Too many complaints. Try again shortly.' }, 429, request)
  }
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.name || String(payload.name).trim().length < 2) errors.name = ['Enter your name.']
  if (!isEmail(payload.email)) errors.email = ['Enter a valid email address.']
  if (!payload.category || String(payload.category).trim().length < 2) errors.category = ['Choose a category.']
  if (!payload.subject || String(payload.subject).trim().length < 2) errors.subject = ['Enter a subject.']
  if (!payload.description || String(payload.description).trim().length < 20) errors.description = ['Describe the issue in at least 20 characters.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const now = new Date().toISOString()
  const reference = `CMP-PUB-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const row: any = await env.DB.prepare(`
    INSERT INTO complaints (reference, customer_id, name, email, phone, category, subject, description, status, priority, created_at, updated_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'open', 'normal', ?, ?) RETURNING *
  `).bind(
    reference, String(payload.name).trim().slice(0, 150), String(payload.email).trim().toLowerCase().slice(0, 150),
    payload.phone ? normalisePhone(String(payload.phone)) : null, String(payload.category).slice(0, 60),
    String(payload.subject).slice(0, 160), String(payload.description).slice(0, 5000), now, now,
  ).first()
  return json({ message: 'Complaint logged. Keep your reference for follow-up.', data: { reference: row.reference, status: row.status } }, 201, request)
}

export async function quote(env: Env, request: Request): Promise<Response> {
  const payload = await body(request)
  const url = new URL(request.url)
  for (const key of ['principal', 'duration_months', 'loan_product_id', 'first_due_date']) {
    if (payload[key] !== undefined && payload[key] !== null) url.searchParams.set(key, String(payload[key]))
  }
  return publicQuote(env, new Request(url.toString(), { method: 'GET', headers: request.headers }))
}

export async function faqs(env: Env, request: Request): Promise<Response> {
  let stored: any = null
  try {
    stored = await env.DB.prepare("SELECT value FROM system_settings WHERE key = 'public_faqs'").first()
  } catch {
    stored = null
  }
  if (stored?.value) {
    try { return json({ data: JSON.parse(String(stored.value)) }, 200, request) } catch { /* fall through */ }
  }
  return json({ data: [] }, 200, request)
}
