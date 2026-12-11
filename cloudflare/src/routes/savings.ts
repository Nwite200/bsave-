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
  return json({ data: { ...presentGoal(row), contributions: (contributions.results ?? []).map(presentContribution) } }, 200, request)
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
  if (!['active', 'paused', 'completed'].includes(String(payload.status))) return validationError(request, { status: ['Choose active, paused or completed.'] })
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
