import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid } from '../auth/session'
import { customerBankingContext, refreshAccount } from './banking'
import { ensureLedgerAccount, ledgerBalance, ledgerTransfer } from '../banking/ledger'
import { presentAccount, reference as makeReference, toKobo, toNaira } from '../banking/present'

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
  ).bind(
    crypto.randomUUID(), userId, action, description, clientIp(request),
    (request.headers.get('user-agent') ?? '').slice(0, 300),
    metadata ? JSON.stringify(metadata) : null, new Date().toISOString(),
  ).run()
}

function decimal(value: unknown): string {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(2) : '0.00'
}

function presentGoal(goal: any): any {
  if (!goal) return null
  return { ...goal, target_amount: decimal(goal.target_amount), contribution_amount: decimal(goal.contribution_amount), sandbox_balance: decimal(goal.sandbox_balance) }
}

function presentContribution(row: any): any {
  return { ...row, amount: decimal(row.amount) }
}

function presentImage(row: any): any {
  return {
    id: row.id, savings_goal_id: row.savings_goal_id, original_name: row.original_name,
    mime_type: row.mime_type, size: Number(row.size ?? 0), caption: row.caption,
    sort_order: Number(row.sort_order ?? 0), created_at: row.created_at,
  }
}

async function savingsAccount(env: Env, goal: any): Promise<void> {
  await ensureLedgerAccount(env, `savings:${goal.id}`, `Savings goal ${goal.id}`, 'liability', 'credit', 'savings_goal', String(goal.id))
}

async function refreshGoal(env: Env, goal: any): Promise<any> {
  const kobo = await ledgerBalance(env, `savings:${goal.id}`)
  const balance = toNaira(kobo)
  const status = goal.status === 'active' && kobo >= toKobo(goal.target_amount) ? 'completed' : goal.status
  await env.DB.prepare('UPDATE savings_goals SET sandbox_balance = ?, status = ?, updated_at = ? WHERE id = ?')
    .bind(balance, status, new Date().toISOString(), goal.id).run()
  return env.DB.prepare('SELECT * FROM savings_goals WHERE id = ?').bind(goal.id).first().then(presentGoal)
}

export async function goals(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM savings_goals WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentGoal) }, 200, request)
}

export async function goal(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Savings goal not found.' }, 404, request)
  const contributions = await env.DB.prepare('SELECT * FROM savings_contributions WHERE savings_goal_id = ? ORDER BY id DESC').bind(row.id).all()
  const images = await env.DB.prepare('SELECT * FROM savings_goal_images WHERE savings_goal_id = ? ORDER BY sort_order, id').bind(row.id).all()
  return json({
    data: {
      ...presentGoal(row),
      contributions: (contributions.results ?? []).map(presentContribution),
      images: (images.results ?? []).map(presentImage),
    },
  }, 200, request)
}

export async function storeGoal(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.name || String(payload.name).trim().length < 2) errors.name = ['Give the goal a name.']
  let target: number
  try { target = toKobo(payload.target_amount) } catch (error: any) { errors.target_amount = [error.message] }
  let contribution = 0
  if (payload.contribution_amount !== undefined && Number(payload.contribution_amount) > 0) {
    try { contribution = toKobo(payload.contribution_amount) } catch (error: any) { errors.contribution_amount = [error.message] }
  }
  if (!payload.target_date) errors.target_date = ['Choose a target date.']
  if (Object.keys(errors).length) return validationError(request, errors)

  const now = new Date().toISOString()
  const reference = `BSG-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`
  const row = await env.DB.prepare(`
    INSERT INTO savings_goals (reference, customer_id, name, category, target_amount, sandbox_balance, contribution_amount, contribution_frequency, target_date, status, notes, property_details, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 'active', ?, ?, ?, ?)
    RETURNING *
  `).bind(
    reference, ctx.customer.id, String(payload.name).trim(), payload.category ?? 'custom', toNaira(target),
    toNaira(contribution), payload.contribution_frequency ?? 'monthly', payload.target_date,
    payload.notes ?? null, payload.property_details ? JSON.stringify(payload.property_details) : null, now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'savings.created', `Savings goal ${reference} created`, { reference })
  return json({ message: 'Savings goal created.', data: presentGoal(row) }, 201, request)
}

export async function updateStatus(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!['active', 'paused', 'completed', 'cancelled'].includes(String(payload.status))) return validationError(request, { status: ['Choose active, paused, completed or cancelled.'] })
  const goalRow: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!goalRow) return json({ message: 'Savings goal not found.' }, 404, request)
  const now = new Date().toISOString()
  await env.DB.prepare('UPDATE savings_goals SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
    .bind(payload.status, payload.status === 'completed' ? now : null, now, goalRow.id).run()
  const updated = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ?').bind(goalRow.id).first()
  return json({ message: 'Savings goal updated.', data: presentGoal(updated) }, 200, request)
}

export async function fundGoal(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  if (goal.status !== 'active') return validationError(request, { goal: ['Only active goals can receive contributions.'] })
  const payload = await body(request)
  let kobo: number
  try { kobo = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  if (await ledgerBalance(env, `wallet:${ctx.customer.id}`) < kobo) return validationError(request, { amount: ['Insufficient sandbox balance.'] })

  await savingsAccount(env, goal)
  try {
    await ledgerTransfer(env, {
      idempotency_key: `savings:fund:${idempotency}`, reference: makeReference('SAV'),
      from_account_id: `wallet:${ctx.customer.id}`, to_account_id: `savings:${goal.id}`, amount_kobo: kobo,
      description: `Savings contribution to ${goal.name}`,
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Savings transfer failed.'] })
  }
  const now = new Date().toISOString()
  await env.DB.prepare('INSERT OR IGNORE INTO savings_contributions (savings_goal_id, customer_id, amount, source, status, contributed_at, note, idempotency_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(goal.id, ctx.customer.id, toNaira(kobo), 'sandbox', 'completed', now.slice(0, 10), payload.note ?? null, `savings:fund:${idempotency}`, now, now).run()
  const fresh = await refreshGoal(env, goal)
  const account = await refreshAccount(env, ctx.account)
  await audit(env, request, ctx.user.id, 'savings.funded', `Savings goal ${goal.reference} funded`, { reference: goal.reference, amount: toNaira(kobo) })
  return json({ message: 'Savings contribution recorded.', data: { goal: presentGoal(fresh), account: presentAccount(account) } }, 201, request)
}

export async function withdrawGoal(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  const payload = await body(request)
  let kobo: number
  try { kobo = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  if (await ledgerBalance(env, `savings:${goal.id}`) < kobo) return validationError(request, { amount: ['Insufficient savings balance.'] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })

  await savingsAccount(env, goal)
  try {
    await ledgerTransfer(env, {
      idempotency_key: `savings:withdraw:${idempotency}`, reference: makeReference('SAV'),
      from_account_id: `savings:${goal.id}`, to_account_id: `wallet:${ctx.customer.id}`, amount_kobo: kobo,
      description: `Savings withdrawal from ${goal.name}`,
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Savings transfer failed.'] })
  }
  const now = new Date().toISOString()
  await env.DB.prepare('INSERT OR IGNORE INTO savings_contributions (savings_goal_id, customer_id, amount, source, status, contributed_at, note, idempotency_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(goal.id, ctx.customer.id, toNaira(kobo), 'withdrawal', 'completed', now.slice(0, 10), payload.note ?? null, `savings:withdraw:${idempotency}`, now, now).run()
  const fresh = await refreshGoal(env, goal)
  const account = await refreshAccount(env, ctx.account)
  await audit(env, request, ctx.user.id, 'savings.withdrawn', `Savings goal ${goal.reference} withdrawal`, { reference: goal.reference, amount: toNaira(kobo) })
  return json({ message: 'Savings withdrawal recorded.', data: { goal: presentGoal(fresh), account: presentAccount(account) } }, 201, request)
}


export async function updateGoal(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  const payload = await body(request)
  const updates: string[] = []
  const bindings: any[] = []
  if (payload.name !== undefined) {
    if (String(payload.name).trim().length < 2) return validationError(request, { name: ['Give the goal a name.'] })
    updates.push('name = ?'); bindings.push(String(payload.name).trim())
  }
  if (payload.category !== undefined) { updates.push('category = ?'); bindings.push(String(payload.category).slice(0, 40)) }
  if (payload.target_amount !== undefined) {
    let value: number
    try { value = toKobo(payload.target_amount) } catch (error: any) { return validationError(request, { target_amount: [error.message] }) }
    updates.push('target_amount = ?'); bindings.push(toNaira(value))
  }
  if (payload.contribution_amount !== undefined) {
    let value = 0
    if (Number(payload.contribution_amount) > 0) {
      try { value = toKobo(payload.contribution_amount) } catch (error: any) { return validationError(request, { contribution_amount: [error.message] }) }
    }
    updates.push('contribution_amount = ?'); bindings.push(toNaira(value))
  }
  if (payload.contribution_frequency !== undefined) { updates.push('contribution_frequency = ?'); bindings.push(String(payload.contribution_frequency).slice(0, 20)) }
  if (payload.target_date !== undefined) { updates.push('target_date = ?'); bindings.push(String(payload.target_date).slice(0, 10)) }
  if (payload.notes !== undefined) { updates.push('notes = ?'); bindings.push(payload.notes ? String(payload.notes).slice(0, 2000) : null) }
  if (!updates.length) return validationError(request, { goal: ['Nothing to update.'] })
  updates.push('updated_at = ?'); bindings.push(new Date().toISOString()); bindings.push(goal.id)
  const updated = await env.DB.prepare(`UPDATE savings_goals SET ${updates.join(', ')} WHERE id = ? RETURNING *`).bind(...bindings).first()
  await audit(env, request, ctx.user.id, 'savings.updated', `Savings goal ${goal.reference} updated`, { reference: goal.reference })
  return json({ message: 'Goal updated.', data: presentGoal(updated) }, 200, request)
}

export async function summaryDownload(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  const contributions = await env.DB.prepare('SELECT * FROM savings_contributions WHERE savings_goal_id = ? ORDER BY id').bind(goal.id).all()
  const target = toKobo(goal.target_amount)
  const funded = toKobo(goal.sandbox_balance)
  const remaining = Math.max(0, target - funded)
  const progress = target > 0 ? ((funded / target) * 100).toFixed(2) : '0.00'
  const lines = [
    'Budget Save Savings & Goals - Planning Summary',
    `Goal,${JSON.stringify(goal.name)}`,
    `Reference,${goal.reference}`,
    `Category,${goal.category}`,
    `Target (NGN),${toNaira(target)}`,
    `Funded to date (NGN),${toNaira(funded)}`,
    `Remaining (NGN),${toNaira(remaining)}`,
    `Progress %,${progress}`,
    `Target date,${goal.target_date}`,
    `Contribution frequency,${goal.contribution_frequency}`,
    '',
    'Date,Amount (NGN),Status,Note',
  ]
  for (const row of contributions.results ?? []) {
    lines.push([row.contributed_at, decimal((row as any).amount), row.status, row.note ?? ''].map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
  }
  lines.push('', 'Disclaimer,"Budget Save Savings & Goals is a planning tool. It does not accept deposits, hold customer funds or pay returns."')
  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="budget-s-goal-${goal.reference}.csv"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

export async function uploadImage(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  let form: FormData
  try { form = await request.formData() } catch { return validationError(request, { image: ['Upload an image using multipart form data.'] }) }
  const file = form.get('image')
  if (!(file instanceof File)) return validationError(request, { image: ['Choose an image to upload.'] })
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return validationError(request, { image: ['The image must be between 1 byte and 5 MB.'] })
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return validationError(request, { image: ['Upload a JPEG, PNG or WebP image.'] })
  const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 100) || 'image'
  const key = `customers/${ctx.customer.id}/savings-goals/${goal.id}/${crypto.randomUUID()}-${safe}`
  await env.DOCUMENTS.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
    customMetadata: { customer_id: String(ctx.customer.id), savings_goal_id: String(goal.id) },
  })
  const now = new Date().toISOString()
  const image: any = await env.DB.prepare(`
    INSERT INTO savings_goal_images (savings_goal_id, path, original_name, mime_type, size, caption, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
  `).bind(goal.id, key, file.name.slice(0, 200), file.type, file.size, form.get('caption') ? String(form.get('caption')).slice(0, 120) : null,
    Number((await env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max FROM savings_goal_images WHERE savings_goal_id = ?').bind(goal.id).first() as any)?.max ?? 0) + 1,
    now, now).first()
  await audit(env, request, ctx.user.id, 'savings.image_added', `Image added to ${goal.reference}`, { reference: goal.reference, image_id: image.id })
  return json({ message: 'Property image added.', data: presentImage(image) }, 201, request)
}

export async function downloadImage(env: Env, request: Request, goalId: string, imageId: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(goalId), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  const image: any = await env.DB.prepare('SELECT * FROM savings_goal_images WHERE id = ? AND savings_goal_id = ?').bind(Number(imageId), goal.id).first()
  if (!image) return json({ message: 'Image not found.' }, 404, request)
  const object = await env.DOCUMENTS.get(image.path)
  if (!object) return json({ message: 'Image file is missing from storage.' }, 404, request)
  return new Response(object.body, {
    status: 200,
    headers: {
      'content-type': image.mime_type ?? object.httpMetadata?.contentType ?? 'application/octet-stream',
      'content-length': String(object.size),
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff',
    },
  })
}

export async function deleteImage(env: Env, request: Request, goalId: string, imageId: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const goal: any = await env.DB.prepare('SELECT * FROM savings_goals WHERE id = ? AND customer_id = ?').bind(Number(goalId), ctx.customer.id).first()
  if (!goal) return json({ message: 'Savings goal not found.' }, 404, request)
  const image: any = await env.DB.prepare('SELECT * FROM savings_goal_images WHERE id = ? AND savings_goal_id = ?').bind(Number(imageId), goal.id).first()
  if (!image) return json({ message: 'Image not found.' }, 404, request)
  await env.DOCUMENTS.delete(image.path)
  await env.DB.prepare('DELETE FROM savings_goal_images WHERE id = ?').bind(image.id).run()
  await audit(env, request, ctx.user.id, 'savings.image_removed', `Image removed from ${goal.reference}`, { reference: goal.reference, image_id: image.id })
  return json({ message: 'Property image removed.' }, 200, request)
}
