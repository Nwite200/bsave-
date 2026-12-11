import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid } from '../auth/session'
import { customerBankingContext } from './banking'
import { toNaira, toKobo } from '../banking/present'

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const value = await request.json()
    return value && typeof value === 'object' ? value as Record<string, any> : {}
  } catch {
    return {}
  }
}

async function audit(env: Env, request: Request, userId: number, action: string, description: string, metadata?: Record<string, unknown>) {
  await env.DB.prepare(
    'INSERT INTO worker_audit_logs (id, user_id, action, description, ip, user_agent, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(crypto.randomUUID(), userId, action, description, clientIp(request),
    (request.headers.get('user-agent') ?? '').slice(0, 300),
    metadata ? JSON.stringify(metadata) : null, new Date().toISOString()).run()
}

export async function storeAddress(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!['residential', 'work', 'business', 'mailing'].includes(payload.type)) errors.type = ['Choose a valid address type.']
  if (!payload.line1 || String(payload.line1).trim().length < 2) errors.line1 = ['Enter the street address.']
  if (!payload.city || String(payload.city).trim().length < 2) errors.city = ['Enter the city.']
  if (!payload.state || String(payload.state).trim().length < 2) errors.state = ['Enter the state.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const count: any = await env.DB.prepare('SELECT COUNT(*) AS count FROM customer_addresses WHERE customer_id = ?').bind(ctx.customer.id).first()
  const primary = Boolean(payload.is_primary) || Number(count?.count ?? 0) === 0
  const now = new Date().toISOString()
  if (primary) await env.DB.prepare('UPDATE customer_addresses SET is_primary = 0, updated_at = ? WHERE customer_id = ?').bind(now, ctx.customer.id).run()
  const address = await env.DB.prepare(`
    INSERT INTO customer_addresses (customer_id, type, line1, line2, city, state, country, postal_code, is_primary, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
  `).bind(
    ctx.customer.id, payload.type, String(payload.line1).trim().slice(0, 200), payload.line2 ? String(payload.line2).slice(0, 200) : null,
    String(payload.city).trim().slice(0, 100), String(payload.state).trim().slice(0, 100),
    payload.country ? String(payload.country).slice(0, 100) : 'Nigeria', payload.postal_code ? String(payload.postal_code).slice(0, 20) : null,
    primary ? 1 : 0, now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'customer.address_added', 'Customer address added', { address_id: (address as any)?.id })
  return json({ message: 'Address saved.', data: address }, 201, request)
}

export async function updateAddress(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM customer_addresses WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!existing) return json({ message: 'Address not found.' }, 404, request)
  const payload = await body(request)
  const updates: string[] = []
  const bindings: any[] = []
  for (const key of ['type', 'line1', 'line2', 'city', 'state', 'country', 'postal_code']) {
    if (payload[key] !== undefined) { updates.push(`${key} = ?`); bindings.push(payload[key] ? String(payload[key]).slice(0, 200) : null) }
  }
  if (payload.is_primary !== undefined) {
    if (payload.is_primary) await env.DB.prepare('UPDATE customer_addresses SET is_primary = 0, updated_at = ? WHERE customer_id = ? AND id != ?').bind(new Date().toISOString(), ctx.customer.id, existing.id).run()
    updates.push('is_primary = ?'); bindings.push(payload.is_primary ? 1 : 0)
  }
  if (!updates.length) return validationError(request, { address: ['Nothing to update.'] })
  updates.push('updated_at = ?'); bindings.push(new Date().toISOString()); bindings.push(existing.id)
  const address = await env.DB.prepare(`UPDATE customer_addresses SET ${updates.join(', ')} WHERE id = ? RETURNING *`).bind(...bindings).first()
  await audit(env, request, ctx.user.id, 'customer.address_updated', 'Customer address updated', { address_id: existing.id })
  return json({ message: 'Address updated.', data: address }, 200, request)
}

export async function storeBusiness(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!payload.name || String(payload.name).trim().length < 2) return validationError(request, { name: ['Enter the business name.'] })
  let revenue = 0
  if (payload.monthly_revenue !== undefined && payload.monthly_revenue !== null && payload.monthly_revenue !== '') {
    try { revenue = toKobo(payload.monthly_revenue) } catch (error: any) { return validationError(request, { monthly_revenue: [error.message] }) }
  }
  const now = new Date().toISOString()
  const business = await env.DB.prepare(`
    INSERT INTO businesses (customer_id, name, rc_number, sector, address, monthly_revenue, years_operating, employees, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
  `).bind(
    ctx.customer.id, String(payload.name).trim().slice(0, 150), payload.rc_number ? String(payload.rc_number).slice(0, 60) : null,
    payload.sector ? String(payload.sector).slice(0, 100) : null, payload.address ? String(payload.address).slice(0, 255) : null,
    toNaira(revenue), Number(payload.years_operating ?? 0), Number(payload.employees ?? 0), now, now,
  ).first()
  await env.DB.prepare(`UPDATE customers SET business_name = ?, business_registration_number = COALESCE(?, business_registration_number),
    business_sector = COALESCE(?, business_sector), business_address = COALESCE(?, business_address), updated_at = ? WHERE id = ?`)
    .bind(String(payload.name).trim().slice(0, 150), payload.rc_number ? String(payload.rc_number).slice(0, 60) : null,
      payload.sector ? String(payload.sector).slice(0, 100) : null, payload.address ? String(payload.address).slice(0, 255) : null, now, ctx.customer.id).run()
  await audit(env, request, ctx.user.id, 'customer.business_added', 'Business details saved', { business_id: (business as any)?.id })
  return json({ message: 'Business details saved.', data: business }, 201, request)
}

export async function storeGuarantor(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.full_name || String(payload.full_name).trim().length < 2) errors.full_name = ['Enter the guarantor name.']
  if (!payload.phone || String(payload.phone).replace(/\D+/g, '').length < 10) errors.phone = ['Enter the guarantor phone.']
  if (!payload.relationship || String(payload.relationship).trim().length < 2) errors.relationship = ['Enter the relationship.']
  if (payload.consent !== true) errors.consent = ['The guarantor must consent to being recorded.']
  if (payload.id_last4 && !/^\d{4}$/.test(String(payload.id_last4))) errors.id_last4 = ['Enter the last 4 digits only.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const now = new Date().toISOString()
  const guarantor = await env.DB.prepare(`
    INSERT INTO guarantors (customer_id, full_name, phone, email, relationship, occupation, employer, address, id_type, id_last4, status, consent_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?) RETURNING *
  `).bind(
    ctx.customer.id, String(payload.full_name).trim().slice(0, 150), String(payload.phone).replace(/\D+/g, '').slice(0, 20),
    payload.email ? String(payload.email).slice(0, 150) : null, String(payload.relationship).trim().slice(0, 60),
    payload.occupation ? String(payload.occupation).slice(0, 100) : null, payload.employer ? String(payload.employer).slice(0, 150) : null,
    payload.address ? String(payload.address).slice(0, 255) : null, payload.id_type ? String(payload.id_type).slice(0, 40) : null,
    payload.id_last4 ? String(payload.id_last4) : null, now, now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'guarantor.added', 'Guarantor added', { guarantor_id: (guarantor as any)?.id })
  return json({ message: 'Guarantor recorded. Verification is pending.', data: guarantor }, 201, request)
}

export async function face(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  let form: FormData
  try { form = await request.formData() } catch { return validationError(request, { selfie: ['Upload a selfie using multipart form data.'] }) }
  if (form.get('consent_biometric') !== 'true' && form.get('consent_biometric') !== '1') {
    return validationError(request, { consent_biometric: ['Biometric consent is required.'] })
  }
  const file = form.get('selfie')
  if (!(file instanceof File)) return validationError(request, { selfie: ['Choose a selfie to upload.'] })
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return validationError(request, { selfie: ['The selfie must be between 1 byte and 5 MB.'] })
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return validationError(request, { selfie: ['Upload a JPEG, PNG or WebP image.'] })
  const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100) || 'selfie'
  const key = `customers/${ctx.customer.id}/kyc/selfie-${crypto.randomUUID()}-${safe}`
  await env.DOCUMENTS.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { customer_id: String(ctx.customer.id), kind: 'selfie' },
  })
  const now = new Date().toISOString()
  const document: any = await env.DB.prepare(`
    INSERT INTO customer_documents (customer_id, type, title, path, original_name, mime_type, size, status, created_at, updated_at)
    VALUES (?, 'selfie', 'Selfie capture', ?, ?, ?, ?, 'pending', ?, ?) RETURNING *
  `).bind(ctx.customer.id, key, file.name.slice(0, 200), file.type, file.size, now, now).first()
  const record: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(ctx.customer.id).first()
  if (record) {
    await env.DB.prepare("UPDATE customer_kyc_records SET liveness_status = 'pending', face_captured_at = ?, updated_at = ? WHERE id = ?")
      .bind(now, now, record.id).run()
  } else {
    await env.DB.prepare(`INSERT INTO customer_kyc_records (customer_id, liveness_status, overall_status, face_captured_at, created_at, updated_at)
      VALUES (?, 'pending', 'not_started', ?, ?, ?)`).bind(ctx.customer.id, now, now, now).run()
  }
  await audit(env, request, ctx.user.id, 'kyc.face_captured', 'Face capture stored for review', { document_id: document.id })
  return json({
    message: 'Face capture stored privately and queued for review. No live biometric match was performed in sandbox mode.',
    data: { document: { id: document.id, type: document.type, status: document.status, created_at: document.created_at }, liveness_status: 'pending', sandbox: true },
  }, 202, request)
}
