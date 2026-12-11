import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid, findSession } from '../auth/session'
import { isAdminUser, loadUser } from '../auth/users'
import { ensureLedgerAccount, ledgerBalance, ledgerPost } from '../banking/ledger'
import { toKobo, toNaira } from '../banking/present'
import { recordTransaction, refreshAccount } from './banking'
import { presentPayout, reconcilePayout } from '../integrations/payout'
import { notifyCustomer } from '../notifications'
import { hashPassword } from '../auth/password'
import { presentWallet, syncWallet } from '../integrations/alatpay'

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const value = await request.json()
    return value && typeof value === 'object' ? value as Record<string, any> : {}
  } catch {
    return {}
  }
}

async function adminContext(env: Env, request: Request, permission: string): Promise<any | Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  if (!(user.permissions ?? []).includes(permission)) return json({ message: 'Forbidden.' }, 403, request)
  return { session, user }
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

function storedKobo(value: unknown): number {
  const raw = String(value ?? '0')
  if (!/^\d+(\.\d+)?$/.test(raw)) return 0
  const [whole, fraction = ''] = raw.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2))
}

function decimal(value: unknown): string {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(2) : '0.00'
}

function parseJson(value: unknown): any {
  if (!value) return null
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return null }
}

function pageParams(url: URL): { page: number; perPage: number; offset: number } {
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(100, Math.max(5, Number(url.searchParams.get('per_page') ?? 25)))
  return { page, perPage, offset: (page - 1) * perPage }
}

function meta(page: number, perPage: number, total: number): Record<string, number> {
  return { current_page: page, last_page: Math.max(1, Math.ceil(total / perPage)), per_page: perPage, total }
}

export async function dashboard(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'dashboard.view')
  if (ctx instanceof Response) return ctx
  const one: any = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM customers) AS customers,
      (SELECT COUNT(*) FROM customers WHERE kyc_status = 'verified') AS verified_customers,
      (SELECT COUNT(*) FROM sandbox_accounts) AS accounts,
      (SELECT COALESCE(SUM(available_balance), 0) FROM sandbox_accounts) AS wallet_balances,
      (SELECT COUNT(*) FROM loan_applications WHERE status IN ('submitted','pending_kyc','under_review','info_required')) AS pending_applications,
      (SELECT COUNT(*) FROM loans WHERE status IN ('active','partially_repaid','overdue')) AS active_loans,
      (SELECT COALESCE(SUM(outstanding_balance), 0) FROM loans WHERE status IN ('active','partially_repaid','overdue')) AS outstanding,
      (SELECT COUNT(*) FROM savings_goals WHERE status = 'active') AS active_goals,
      (SELECT COUNT(*) FROM bill_payments) AS bill_payments,
      (SELECT COUNT(*) FROM payout_requests) AS payouts,
      (SELECT COUNT(*) FROM ajo_groups WHERE status = 'pending_approval') AS pending_ajo
    `).first()
  const recentApplications = await env.DB.prepare(`
    SELECT a.id, a.reference, a.status, a.principal, a.created_at, c.reference AS customer_reference,
      TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name
    FROM loan_applications a LEFT JOIN customers c ON c.id = a.customer_id ORDER BY a.id DESC LIMIT 5
  `).all()
  const recentPayments = await env.DB.prepare('SELECT * FROM payment_records ORDER BY id DESC LIMIT 5').all()
  return json({
    data: {
      summary: {
        customers: Number(one?.customers ?? 0),
        verified_customers: Number(one?.verified_customers ?? 0),
        accounts: Number(one?.accounts ?? 0),
        wallet_balances: decimal(one?.wallet_balances),
        pending_applications: Number(one?.pending_applications ?? 0),
        active_loans: Number(one?.active_loans ?? 0),
        outstanding: decimal(one?.outstanding),
        active_goals: Number(one?.active_goals ?? 0),
        bill_payments: Number(one?.bill_payments ?? 0),
        payouts: Number(one?.payouts ?? 0),
        pending_ajo: Number(one?.pending_ajo ?? 0),
      },
      recent_applications: (recentApplications.results ?? []).map((row: any) => ({ ...row, principal: decimal(row.principal) })),
      recent_payments: (recentPayments.results ?? []).map((row: any) => ({ ...row, amount: decimal(row.amount) })),
    },
  }, 200, request)
}

export async function customers(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'customers.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const search = url.searchParams.get('search')
  const kyc = url.searchParams.get('kyc_status')
  const where: string[] = []
  const bindings: any[] = []
  if (search) {
    where.push("(c.reference LIKE ? OR c.phone LIKE ? OR u.email LIKE ? OR TRIM(c.first_name || ' ' || c.last_name) LIKE ?)")
    const term = `%${search}%`
    bindings.push(term, term, term, term)
  }
  if (kyc) { where.push('c.kyc_status = ?'); bindings.push(kyc) }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM customers c LEFT JOIN users u ON u.id = c.user_id ${clause}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT c.id, c.reference, c.first_name, c.middle_name, c.last_name, c.phone, c.kyc_status, c.onboarding_step, c.created_at,
      u.email, u.status AS user_status,
      (SELECT COUNT(*) FROM loans l WHERE l.customer_id = c.id) AS loans_count,
      (SELECT COALESCE(SUM(available_balance), 0) FROM sandbox_accounts a WHERE a.customer_id = c.id) AS wallet_balance
    FROM customers c LEFT JOIN users u ON u.id = c.user_id ${clause}
    ORDER BY c.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, offset).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({
      ...row,
      full_name: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '),
      wallet_balance: decimal(row.wallet_balance),
    })),
    meta: meta(page, perPage, Number(total?.count ?? 0)),
  }, 200, request)
}

export async function customer(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'customers.view')
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare(`
    SELECT c.*, u.email, u.status AS user_status, u.created_at AS user_created_at
    FROM customers c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?
  `).bind(Number(id)).first()
  if (!row) return json({ message: 'Customer not found.' }, 404, request)
  const accounts = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(row.id).all()
  const kyc: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(row.id).first()
  const loans = await env.DB.prepare('SELECT * FROM loans WHERE customer_id = ? ORDER BY id DESC').bind(row.id).all()
  const goals = await env.DB.prepare('SELECT * FROM savings_goals WHERE customer_id = ? ORDER BY id DESC').bind(row.id).all()
  return json({
    data: {
      ...row,
      full_name: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '),
      accounts: (accounts.results ?? []).map((account: any) => ({ ...account, ledger_balance: decimal(account.ledger_balance), available_balance: decimal(account.available_balance) })),
      kyc_record: kyc ? { ...kyc, bvn_fingerprint: undefined, nin_fingerprint: undefined } : null,
      loans: (loans.results ?? []).map((loan: any) => ({ ...loan, principal: decimal(loan.principal), outstanding_balance: decimal(loan.outstanding_balance) })),
      savings_goals: (goals.results ?? []).map((goal: any) => ({ ...goal, target_amount: decimal(goal.target_amount), sandbox_balance: decimal(goal.sandbox_balance) })),
    },
  }, 200, request)
}

export async function kycList(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'kyc.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const status = url.searchParams.get('status')
  const where = status ? 'WHERE c.kyc_status = ?' : ''
  const bindings = status ? [status] : []
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM customers c ${where}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT c.id AS customer_id, c.reference, c.kyc_status, c.phone, c.created_at,
      TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name,
      k.id AS kyc_id, k.bvn_last4, k.nin_last4, k.overall_status, k.verified_at, k.review_notes
    FROM customers c LEFT JOIN customer_kyc_records k ON k.customer_id = c.id
    ${where} ORDER BY c.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, offset).all()
  return json({ data: rows.results ?? [], meta: meta(page, perPage, Number(total?.count ?? 0)) }, 200, request)
}

export async function kycShow(env: Env, request: Request, customerId: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'kyc.view')
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare(`
    SELECT c.id AS customer_id, c.reference, c.kyc_status, c.phone,
      TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name,
      k.*
    FROM customers c LEFT JOIN customer_kyc_records k ON k.customer_id = c.id WHERE c.id = ?
  `).bind(Number(customerId)).first()
  if (!row) return json({ message: 'Customer not found.' }, 404, request)
  const documents = await env.DB.prepare('SELECT id, type, title, original_name, mime_type, size, status, created_at FROM customer_documents WHERE customer_id = ? ORDER BY id DESC').bind(row.customer_id).all()
  return json({
    data: {
      ...row, bvn_fingerprint: undefined, nin_fingerprint: undefined,
      metadata: parseJson(row.metadata), documents: documents.results ?? [],
    },
  }, 200, request)
}

export async function verifyKyc(env: Env, request: Request, customerId: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'kyc.review')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const row: any = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(Number(customerId)).first()
  if (!row) return json({ message: 'Customer not found.' }, 404, request)
  const now = new Date().toISOString()
  const notes = payload.notes ? String(payload.notes).slice(0, 1500) : null
  await env.DB.prepare("UPDATE customers SET kyc_status = 'verified', updated_at = ? WHERE id = ?").bind(now, row.id).run()
  const record: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(row.id).first()
  if (record) {
    await env.DB.prepare("UPDATE customer_kyc_records SET overall_status = 'verified', verified_at = ?, reviewed_by = ?, review_notes = ?, updated_at = ? WHERE id = ?")
      .bind(now, ctx.user.id, notes, now, record.id).run()
  }
  await audit(env, request, ctx.user.id, 'kyc.verified', `KYC verified for ${row.reference}`, { customer_reference: row.reference, notes })
  await notifyCustomer(env, row.id, 'kyc', 'KYC verified', 'Your identity verification is complete.', { reference: row.reference })
  return json({ message: 'KYC verified.', data: { customer_id: row.id, reference: row.reference, kyc_status: 'verified' } }, 200, request)
}

export async function rejectKyc(env: Env, request: Request, customerId: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'kyc.review')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const reason = String(payload.reason ?? '').trim()
  if (reason.length < 10) return validationError(request, { reason: ['Give a rejection reason of at least 10 characters.'] })
  const row: any = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(Number(customerId)).first()
  if (!row) return json({ message: 'Customer not found.' }, 404, request)
  const now = new Date().toISOString()
  await env.DB.prepare("UPDATE customers SET kyc_status = 'rejected', updated_at = ? WHERE id = ?").bind(now, row.id).run()
  const record: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(row.id).first()
  if (record) {
    await env.DB.prepare("UPDATE customer_kyc_records SET overall_status = 'rejected', reviewed_by = ?, review_notes = ?, updated_at = ? WHERE id = ?")
      .bind(ctx.user.id, reason, now, record.id).run()
  }
  await audit(env, request, ctx.user.id, 'kyc.rejected', `KYC rejected for ${row.reference}`, { customer_reference: row.reference, reason })
  await notifyCustomer(env, row.id, 'kyc', 'KYC needs attention', `Your KYC review was rejected: ${reason}`, { reference: row.reference })
  return json({ message: 'KYC rejected.', data: { customer_id: row.id, reference: row.reference, kyc_status: 'rejected' } }, 200, request)
}

export async function ajoGroups(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'dashboard.view')
  if (ctx instanceof Response) return ctx
  const status = new URL(request.url).searchParams.get('status')
  const rows = await env.DB.prepare(`
    SELECT g.*, c.reference AS creator_reference, TRIM(c.first_name || ' ' || c.last_name) AS creator_name
    FROM ajo_groups g LEFT JOIN customers c ON c.id = g.creator_id
    ${status ? 'WHERE g.status = ?' : ''} ORDER BY g.id DESC LIMIT 100
  `).bind(...(status ? [status] : [])).all()
  const data = []
  for (const group of rows.results ?? []) {
    const members = await env.DB.prepare('SELECT * FROM ajo_members WHERE group_id = ? ORDER BY position').bind((group as any).id).all()
    data.push({ ...group, schedule: parseJson((group as any).schedule) ?? [], members: members.results ?? [] })
  }
  return json({ data }, 200, request)
}

export async function approveAjo(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'dashboard.view')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const group: any = await env.DB.prepare('SELECT * FROM ajo_groups WHERE id = ?').bind(Number(id)).first()
  if (!group) return json({ message: 'Ajo group not found.' }, 404, request)
  if (group.status !== 'pending_approval') return validationError(request, { group: ['This group has already been reviewed.'] })
  const members = await env.DB.prepare('SELECT * FROM ajo_members WHERE group_id = ? ORDER BY position').bind(group.id).all()
  const memberRows = members.results ?? []
  const order = (parseJson(group.payout_order) ?? memberRows.map((_, index) => index)).map(Number)
  for (let index = 0; index < memberRows.length; index++) if (!order.includes(index)) order.push(index)
  const start = new Date(`${group.start_date}T00:00:00.000Z`)
  const schedule = order.map((memberIndex: number, cycleIndex: number) => {
    const member = memberRows[memberIndex] ?? memberRows[cycleIndex]
    const date = new Date(start)
    if (group.frequency === 'weekly') date.setUTCDate(date.getUTCDate() + cycleIndex * 7)
    else date.setUTCMonth(date.getUTCMonth() + cycleIndex)
    return {
      cycle: cycleIndex + 1,
      date: date.toISOString().slice(0, 10),
      recipient_member_id: member?.id ?? null,
      recipient_name: member?.name ?? null,
      amount: toNaira(toKobo(group.contribution_amount) * memberRows.length),
    }
  })
  const now = new Date().toISOString()
  const updated = await env.DB.prepare("UPDATE ajo_groups SET status = 'active', approved_by = ?, approved_at = ?, schedule = ?, updated_at = ? WHERE id = ? RETURNING *")
    .bind(ctx.user.id, now, JSON.stringify(schedule), now, group.id).first()
  await audit(env, request, ctx.user.id, 'ajo.approved', `Ajo group ${group.reference} approved`, { reference: group.reference })
  return json({ message: 'Ajo group approved.', data: { ...updated, schedule, members: memberRows } }, 200, request)
}

export async function rejectAjo(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'dashboard.view')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const reason = String(payload.reason ?? '').trim()
  if (reason.length < 10) return validationError(request, { reason: ['Give a rejection reason of at least 10 characters.'] })
  const group: any = await env.DB.prepare('SELECT * FROM ajo_groups WHERE id = ?').bind(Number(id)).first()
  if (!group) return json({ message: 'Ajo group not found.' }, 404, request)
  if (group.status !== 'pending_approval') return validationError(request, { group: ['This group has already been reviewed.'] })
  const now = new Date().toISOString()
  const updated = await env.DB.prepare("UPDATE ajo_groups SET status = 'rejected', rejection_reason = ?, updated_at = ? WHERE id = ? RETURNING *")
    .bind(reason, now, group.id).first()
  await audit(env, request, ctx.user.id, 'ajo.rejected', `Ajo group ${group.reference} rejected`, { reference: group.reference, reason })
  return json({ message: 'Ajo group rejected.', data: updated }, 200, request)
}

export async function dailySavingsList(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'dashboard.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(`
    SELECT a.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM daily_savings_accounts a LEFT JOIN customers c ON c.id = a.customer_id ORDER BY a.id DESC LIMIT 200
  `).all()
  const data = []
  for (const account of rows.results ?? []) {
    const transactions = await env.DB.prepare('SELECT * FROM daily_savings_transactions WHERE account_id = ? ORDER BY id DESC LIMIT 10').bind((account as any).id).all()
    data.push({
      ...account, balance: decimal((account as any).balance), daily_target: decimal((account as any).daily_target),
      monthly_deduction: decimal((account as any).monthly_deduction),
      history: (transactions.results ?? []).map((row: any) => ({ ...row, amount: decimal(row.amount), balance_after: decimal(row.balance_after) })),
    })
  }
  return json({ data }, 200, request)
}

export async function creditDailySavings(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'dashboard.view')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  let amount: number
  try { amount = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  if (amount > 50000000) return validationError(request, { amount: ['Daily savings credit cannot exceed ₦500,000.'] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const customerRow: any = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(Number(payload.customer_id)).first()
  if (!customerRow) return json({ message: 'Customer not found.' }, 404, request)
  const collectionDate = String(payload.collection_date ?? new Date().toISOString().slice(0, 10)).slice(0, 10)
  if (collectionDate > new Date().toISOString().slice(0, 10)) return validationError(request, { collection_date: ['Collection date cannot be in the future.'] })
  const existing: any = await env.DB.prepare('SELECT * FROM daily_savings_transactions WHERE idempotency_key = ?').bind(idempotency).first()
  if (existing) return json({ message: 'This daily savings credit was already recorded.', data: { transaction: existing } }, 200, request)

  const now = new Date().toISOString()
  let account: any = await env.DB.prepare('SELECT * FROM daily_savings_accounts WHERE customer_id = ?').bind(customerRow.id).first()
  if (!account) {
    const next = new Date(now); next.setUTCDate(next.getUTCDate() + 30)
    account = await env.DB.prepare(`
      INSERT INTO daily_savings_accounts (customer_id, account_number, balance, daily_target, status, start_date, cycle_days,
        monthly_deduction, next_settlement_date, officer_id, created_at, updated_at)
      VALUES (?, ?, '0.00', '1000.00', 'active', ?, 30, '1000.00', ?, ?, ?, ?) RETURNING *
    `).bind(customerRow.id, `DSA${String(customerRow.id).padStart(8, '0')}`, now.slice(0, 10), next.toISOString().slice(0, 10), ctx.user.id, now, now).first()
  }
  const duplicate: any = await env.DB.prepare('SELECT id FROM daily_savings_transactions WHERE account_id = ? AND collection_date = ?').bind(account.id, collectionDate).first()
  if (duplicate) return validationError(request, { collection_date: ['A collection already exists for this customer on this date.'] })

  const dailyLiability = `daily:${customerRow.id}`
  await ensureLedgerAccount(env, 'platform:daily_officer_cash', 'Cash held by field officers', 'asset', 'debit')
  await ensureLedgerAccount(env, dailyLiability, `Daily savings ${customerRow.id}`, 'liability', 'credit', 'customer', String(customerRow.id))
  try {
    await ledgerPost(env, {
      idempotency_key: `daily:${idempotency}`, reference: `DSV-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      type: 'daily_savings_credit', description: `Daily savings credit for ${customerRow.reference}`,
      lines: [
        { account_id: 'platform:daily_officer_cash', direction: 'debit', amount_kobo: amount, memo: 'Cash held by field officer' },
        { account_id: dailyLiability, direction: 'credit', amount_kobo: amount, memo: 'Customer daily contribution liability' },
      ],
      metadata: { customer_id: customerRow.id, agent_id: ctx.user.id, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger posting failed.'] })
  }
  const balance = await ledgerBalance(env, dailyLiability)
  const transaction: any = await env.DB.prepare(`
    INSERT INTO daily_savings_transactions (account_id, customer_id, agent_id, reference, receipt_number, collection_date, idempotency_key,
      amount, type, balance_after, narration, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'credit', ?, ?, 'completed', ?, ?) RETURNING *
  `).bind(
    account.id, customerRow.id, ctx.user.id, `DSV-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    `DR-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`, collectionDate, idempotency,
    toNaira(amount), toNaira(balance), payload.note ? String(payload.note).slice(0, 200) : `Daily savings collected by ${ctx.user.name}`, now, now,
  ).first()
  await env.DB.prepare("UPDATE daily_savings_accounts SET balance = ?, officer_id = ?, updated_at = ? WHERE id = ?").bind(toNaira(balance), ctx.user.id, now, account.id).run()
  await audit(env, request, ctx.user.id, 'daily_savings.credit', `Daily savings credit ${transaction.reference}`, { reference: transaction.reference, amount: toNaira(amount), customer: customerRow.reference })
  return json({ message: 'Daily savings credited.', data: { transaction: { ...transaction, amount: toNaira(amount), balance_after: toNaira(balance) }, account: { ...account, balance: toNaira(balance) } } }, 201, request)
}

export async function bankingAccounts(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(`
    SELECT a.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM sandbox_accounts a LEFT JOIN customers c ON c.id = a.customer_id ORDER BY a.customer_id
  `).all()
  return json({ data: (rows.results ?? []).map((row: any) => ({ ...row, ledger_balance: decimal(row.ledger_balance), available_balance: decimal(row.available_balance) })) }, 200, request)
}

export async function bankingTransactions(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const search = url.searchParams.get('search')
  const where: string[] = []
  const bindings: any[] = []
  if (search) {
    where.push('(t.reference LIKE ? OR t.narration LIKE ? OR t.counterparty_name LIKE ? OR a.account_number LIKE ?)')
    const term = `%${search}%`
    bindings.push(term, term, term, term)
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM sandbox_transactions t LEFT JOIN sandbox_accounts a ON a.id = t.account_id ${clause}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT t.*, a.account_number FROM sandbox_transactions t LEFT JOIN sandbox_accounts a ON a.id = t.account_id
    ${clause} ORDER BY t.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, offset).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({ ...row, amount: decimal(row.amount), fee: decimal(row.fee), balance_after: decimal(row.balance_after), metadata: parseJson(row.metadata) })),
    meta: meta(page, perPage, Number(total?.count ?? 0)),
  }, 200, request)
}

export async function adminTrialBalance(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const stub = env.LEDGER.get(env.LEDGER.idFromName('NGN'))
  const response = await stub.fetch(new Request('https://ledger/trial-balance'))
  const data = await response.json()
  return json({ data }, response.status, request)
}

export async function payouts(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const status = new URL(request.url).searchParams.get('status')
  const rows = await env.DB.prepare(`
    SELECT p.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM payout_requests p LEFT JOIN customers c ON c.id = p.customer_id
    ${status ? 'WHERE p.status = ?' : ''} ORDER BY p.id DESC LIMIT 100
  `).bind(...(status ? [status] : [])).all()
  const data = []
  for (const row of rows.results ?? []) data.push(await presentPayout(env, row))
  return json({ data }, 200, request)
}

export async function payout(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM payout_requests WHERE id = ?').bind(Number(id)).first()
  if (!row) return json({ message: 'Withdrawal not found.' }, 404, request)
  return json({ data: await presentPayout(env, row) }, 200, request)
}

export async function reconcilePayoutAdmin(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const row: any = await env.DB.prepare('SELECT * FROM payout_requests WHERE id = ?').bind(Number(id)).first()
  if (!row) return json({ message: 'Withdrawal not found.' }, 404, request)
  try {
    const updated = await reconcilePayout(env, row)
    await audit(env, request, ctx.user.id, 'payout.reconciled', `Payout ${row.reference} reconciled`, { reference: row.reference })
    return json({ message: 'Status updated.', data: await presentPayout(env, updated) }, 200, request)
  } catch (error: any) {
    return json({ message: error?.message ?? 'Reconciliation failed.', error: error?.code }, error?.status ?? 422, request)
  }
}

export async function alatpayWallets(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(`
    SELECT w.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || c.last_name) AS customer_name, c.phone AS customer_phone
    FROM alatpay_wallets w LEFT JOIN customers c ON c.id = w.customer_id ORDER BY w.id DESC LIMIT 100
  `).all()
  const data = []
  for (const row of rows.results ?? []) data.push({ ...(await presentWallet(env, row)), customer: { reference: (row as any).customer_reference, name: (row as any).customer_name, phone: (row as any).customer_phone } })
  return json({ data }, 200, request)
}

export async function syncAlatpayWallet(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const wallet: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE id = ?').bind(Number(id)).first()
  if (!wallet) return json({ message: 'ALATPay wallet not found.' }, 404, request)
  try {
    const result = await syncWallet(env, wallet)
    await audit(env, request, ctx.user.id, 'alatpay.synced', `ALATPay wallet ${wallet.id} synced`, { wallet_id: wallet.id, ...result })
    return json({ message: result.credited > 0 ? `${result.credited} new payment(s) credited.` : 'No new payments found.', data: result }, 200, request)
  } catch (error: any) {
    return json({ message: error?.message ?? 'ALATPay sync failed.', error: error?.code }, error?.status ?? 422, request)
  }
}

export async function vipInvestments(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(`
    SELECT v.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM vip_investments v LEFT JOIN customers c ON c.id = v.customer_id ORDER BY v.id DESC LIMIT 100
  `).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({
      ...row, principal: decimal(row.principal), monthly_payout: decimal(row.monthly_payout),
      total_return: decimal(row.total_return), total_paid: decimal(row.total_paid),
    })),
  }, 200, request)
}

export async function advanceVip(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const plan: any = await env.DB.prepare('SELECT * FROM vip_investments WHERE id = ?').bind(Number(id)).first()
  if (!plan) return json({ message: 'VIP Investment not found.' }, 404, request)
  if (plan.status !== 'active') return validationError(request, { status: ['Only active VIP Investments can be advanced.'] })
  const sequence = Number(plan.payouts_made) + 1
  if (sequence > Number(plan.tenor_months)) return validationError(request, { status: ['This plan has no remaining payouts.'] })
  const existing: any = await env.DB.prepare("SELECT * FROM vip_investment_payouts WHERE vip_investment_id = ? AND kind = 'monthly' AND sequence = ?").bind(plan.id, sequence).first()
  if (existing) return json({ message: 'This monthly payout was already posted.', data: { payout: { ...existing, amount: decimal(existing.amount) } } }, 200, request)

  const amount = toKobo(plan.monthly_payout)
  const dailyWallet = `wallet:${plan.customer_id}`
  await ensureLedgerAccount(env, 'platform:vip_return_expense', 'VIP monthly return expense', 'expense', 'debit')
  const key = `vip:${plan.id}:month:${sequence}`
  const reference = `VIPP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  try {
    await ledgerPost(env, {
      idempotency_key: key, reference, type: 'vip_return', description: `VIP monthly return ${plan.reference} month ${sequence}`,
      lines: [
        { account_id: 'platform:vip_return_expense', direction: 'debit', amount_kobo: amount, memo: 'VIP monthly return expense' },
        { account_id: dailyWallet, direction: 'credit', amount_kobo: amount, memo: 'Customer wallet' },
      ],
      metadata: { investment_id: plan.id, sequence, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { payout: [error.message ?? 'Ledger posting failed.'] })
  }
  const account: any = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(plan.customer_id).first()
  let transaction: any = null
  if (account) {
    const refreshed = await refreshAccount(env, account)
    transaction = await recordTransaction(env, {
      account_id: account.id, reference, idempotency_key: `${key}:wallet`, type: 'vip_return', direction: 'credit',
      amount: toNaira(amount), balance_after: refreshed.available_balance,
      narration: `VIP monthly return · month ${sequence} of ${plan.tenor_months}`, metadata: { investment_id: plan.id, sequence, demo: true },
      created_at: new Date().toISOString(),
    })
  }
  const payout: any = await env.DB.prepare(`
    INSERT INTO vip_investment_payouts (vip_investment_id, reference, kind, sequence, amount, status, sandbox_transaction_id, paid_at, created_at, updated_at)
    VALUES (?, ?, 'monthly', ?, ?, 'posted', ?, ?, ?, ?) RETURNING *
  `).bind(plan.id, `VIPP-${reference.slice(-6)}-${sequence}`, sequence, toNaira(amount), transaction?.id ?? null, new Date().toISOString(), new Date().toISOString(), new Date().toISOString()).first()

  const now = new Date().toISOString()
  if (sequence >= Number(plan.tenor_months)) {
    await ensureLedgerAccount(env, 'platform:vip_principal', 'VIP Investment principal held', 'liability', 'credit')
    const principal = toKobo(plan.principal)
    await ledgerPost(env, {
      idempotency_key: `${key}:principal`, reference: `${reference}-P`, type: 'vip_principal_return',
      description: `VIP principal return ${plan.reference}`,
      lines: [
        { account_id: 'platform:vip_principal', direction: 'debit', amount_kobo: principal, memo: 'Release VIP principal' },
        { account_id: dailyWallet, direction: 'credit', amount_kobo: principal, memo: 'Principal returned to customer' },
      ],
      metadata: { investment_id: plan.id, demo: true },
    })
    if (account) {
      const refreshed = await refreshAccount(env, account)
      await recordTransaction(env, {
        account_id: account.id, reference: `${reference}-P`, idempotency_key: `${key}:principal:wallet`, type: 'vip_principal_return',
        direction: 'credit', amount: toNaira(principal), balance_after: refreshed.available_balance,
        narration: 'VIP Investment principal returned', metadata: { investment_id: plan.id, demo: true }, created_at: now,
      })
    }
    const totalPaid = storedKobo(plan.total_paid) + amount
    await env.DB.prepare(`UPDATE vip_investments SET status = 'completed', payouts_made = ?, total_paid = ?, principal_returned_at = ?, completed_at = ?, updated_at = ? WHERE id = ?`)
      .bind(sequence, toNaira(totalPaid), now, now, now, plan.id).run()
  } else {
    const next = new Date(plan.started_at); next.setUTCMonth(next.getUTCMonth() + sequence + 1)
    await env.DB.prepare('UPDATE vip_investments SET payouts_made = ?, total_paid = ?, next_payout_at = ?, updated_at = ? WHERE id = ?')
      .bind(sequence, toNaira(storedKobo(plan.total_paid) + amount), next.toISOString(), now, plan.id).run()
  }
  await audit(env, request, ctx.user.id, 'vip_investment.payout', `VIP Investment ${plan.reference} paid month ${sequence}`, { reference: plan.reference, sequence })
  return json({ message: `VIP month ${sequence} paid.`, data: { payout: { ...payout, amount: toNaira(amount) } } }, 201, request)
}

export async function portfolio(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const loans: any = await env.DB.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(principal), 0) AS principal, COALESCE(SUM(outstanding_balance), 0) AS outstanding,
      COALESCE(SUM(total_paid), 0) AS repaid
    FROM loans WHERE status IN ('active','partially_repaid','overdue')
  `).first()
  const closed: any = await env.DB.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(total_paid),0) AS repaid FROM loans WHERE status = 'completed'").first()
  return json({
    data: {
      active_loans: Number(loans?.count ?? 0),
      active_principal: decimal(loans?.principal),
      outstanding: decimal(loans?.outstanding),
      repaid: decimal(loans?.repaid),
      completed_loans: Number(closed?.count ?? 0),
      completed_repaid: decimal(closed?.repaid),
    },
  }, 200, request)
}

export async function auditLogs(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'audit.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const total: any = await env.DB.prepare('SELECT COUNT(*) AS count FROM worker_audit_logs').first()
  const rows = await env.DB.prepare('SELECT * FROM worker_audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?').bind(perPage, offset).all()
  return json({ data: rows.results ?? [], meta: meta(page, perPage, Number(total?.count ?? 0)) }, 200, request)
}

async function balanceOrZero(env: Env, accountId: string): Promise<number> {
  try { return await ledgerBalance(env, accountId) } catch { return 0 }
}

export async function reconciliation(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const mismatches: Array<Record<string, unknown>> = []
  let checked = 0

  const accounts = await env.DB.prepare('SELECT id, customer_id, account_number, available_balance FROM sandbox_accounts ORDER BY customer_id').all()
  for (const account of accounts.results ?? []) {
    checked++
    const expected = storedKobo((account as any).available_balance)
    const actual = await balanceOrZero(env, `wallet:${(account as any).customer_id}`)
    if (expected !== actual) {
      mismatches.push({
        type: 'wallet_balance', account_number: (account as any).account_number, customer_id: (account as any).customer_id,
        expected_kobo: expected, actual_kobo: actual, difference_kobo: expected - actual,
      })
    }
  }

  const goals = await env.DB.prepare('SELECT id, reference, sandbox_balance FROM savings_goals ORDER BY id').all()
  for (const goal of goals.results ?? []) {
    checked++
    const expected = storedKobo((goal as any).sandbox_balance)
    const actual = await balanceOrZero(env, `savings:${(goal as any).id}`)
    if (expected !== actual) {
      mismatches.push({ type: 'savings_goal', reference: (goal as any).reference, expected_kobo: expected, actual_kobo: actual, difference_kobo: expected - actual })
    }
  }

  const loans = await env.DB.prepare('SELECT id, reference, total_paid, outstanding_balance FROM loans ORDER BY id').all()
  for (const loan of loans.results ?? []) {
    checked++
    const schedules = await env.DB.prepare('SELECT total_due, amount_paid FROM loan_schedules WHERE loan_id = ?').bind((loan as any).id).all()
    let remaining = 0
    for (const row of schedules.results ?? []) remaining += Math.max(0, storedKobo((row as any).total_due) - storedKobo((row as any).amount_paid))
    const expected = storedKobo((loan as any).outstanding_balance)
    if (expected !== remaining) {
      mismatches.push({ type: 'loan_outstanding', reference: (loan as any).reference, expected_kobo: expected, actual_kobo: remaining, difference_kobo: expected - remaining })
    }
    const payments: any = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payment_records WHERE loan_id = ? AND status = 'confirmed'").bind((loan as any).id).first()
    const paid = storedKobo((loan as any).total_paid)
    if (paid !== storedKobo(payments?.total)) {
      mismatches.push({ type: 'loan_total_paid', reference: (loan as any).reference, expected_kobo: paid, actual_kobo: storedKobo(payments?.total), difference_kobo: paid - storedKobo(payments?.total) })
    }
  }

  const trialResponse = await env.LEDGER.get(env.LEDGER.idFromName('NGN')).fetch(new Request('https://ledger/trial-balance'))
  const trial: any = await trialResponse.json()
  if (!trial.balanced) mismatches.push({ type: 'trial_balance', expected_kobo: trial.total_debit_kobo, actual_kobo: trial.total_credit_kobo, difference_kobo: trial.total_debit_kobo - trial.total_credit_kobo })

  return json({
    data: {
      checked,
      balanced: mismatches.length === 0,
      mismatches,
      trial_balanced: trial.balanced,
      checked_at: new Date().toISOString(),
      note: 'Compares D1 read-model balances, savings goals and loan schedules with the authoritative Durable Object ledger.',
    },
  }, 200, request)
}

export async function paymentsList(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'payments.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const status = url.searchParams.get('status')
  const where = status ? 'WHERE p.status = ?' : ''
  const bindings = status ? [status] : []
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM payment_records p ${where}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT p.*, l.reference AS loan_reference, c.reference AS customer_reference,
      TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM payment_records p
    LEFT JOIN loans l ON l.id = p.loan_id
    LEFT JOIN customers c ON c.id = p.customer_id
    ${where} ORDER BY p.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, offset).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({ ...row, amount: decimal(row.amount) })),
    meta: meta(page, perPage, Number(total?.count ?? 0)),
  }, 200, request)
}

export async function collectionsSummary(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'collections.view')
  if (ctx instanceof Response) return ctx
  const today = new Date().toISOString().slice(0, 10)
  const week = new Date(); week.setUTCDate(week.getUTCDate() + 7)
  const month = new Date(); month.setUTCDate(month.getUTCDate() + 30)
  const summary: any = await env.DB.prepare(`SELECT
      COALESCE(SUM(l.outstanding_balance), 0) AS outstanding,
      COUNT(*) AS active_loans
    FROM loans l WHERE l.status IN ('active','partially_repaid','overdue')`).first()
  const overdue: any = await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(s.total_due - s.amount_paid), 0) AS amount
    FROM loan_schedules s JOIN loans l ON l.id = s.loan_id
    WHERE s.status IN ('pending','partial','overdue') AND s.due_date < ? AND l.status IN ('active','partially_repaid','overdue')`).bind(today).first()
  const dueWeek: any = await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(s.total_due - s.amount_paid), 0) AS amount
    FROM loan_schedules s JOIN loans l ON l.id = s.loan_id
    WHERE s.status IN ('pending','partial','overdue') AND s.due_date >= ? AND s.due_date <= ? AND l.status IN ('active','partially_repaid','overdue')`)
    .bind(today, week.toISOString().slice(0, 10)).first()
  const dueMonth: any = await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(s.total_due - s.amount_paid), 0) AS amount
    FROM loan_schedules s JOIN loans l ON l.id = s.loan_id
    WHERE s.status IN ('pending','partial','overdue') AND s.due_date >= ? AND s.due_date <= ? AND l.status IN ('active','partially_repaid','overdue')`)
    .bind(today, month.toISOString().slice(0, 10)).first()
  return json({
    data: {
      outstanding: decimal(summary?.outstanding),
      active_loans: Number(summary?.active_loans ?? 0),
      overdue: { count: Number(overdue?.count ?? 0), amount: decimal(overdue?.amount) },
      due_next_7_days: { count: Number(dueWeek?.count ?? 0), amount: decimal(dueWeek?.amount) },
      due_next_30_days: { count: Number(dueMonth?.count ?? 0), amount: decimal(dueMonth?.amount) },
      as_of: today,
    },
  }, 200, request)
}

async function scheduleRows(env: Env, request: Request, overdue: boolean): Promise<Response> {
  const ctx = await adminContext(env, request, 'collections.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const today = new Date().toISOString().slice(0, 10)
  const horizon = new Date(); horizon.setUTCDate(horizon.getUTCDate() + Number(url.searchParams.get('days') ?? 30))
  const condition = overdue ? 's.due_date < ?' : 's.due_date >= ? AND s.due_date <= ?'
  const bindings = overdue ? [today] : [today, horizon.toISOString().slice(0, 10)]
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM loan_schedules s JOIN loans l ON l.id = s.loan_id
    WHERE s.status IN ('pending','partial','overdue') AND ${condition} AND l.status IN ('active','partially_repaid','overdue')`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT s.*, l.reference AS loan_reference, l.customer_id, c.reference AS customer_reference,
      TRIM(c.first_name || ' ' || c.last_name) AS customer_name, c.phone AS customer_phone
    FROM loan_schedules s JOIN loans l ON l.id = s.loan_id LEFT JOIN customers c ON c.id = l.customer_id
    WHERE s.status IN ('pending','partial','overdue') AND ${condition} AND l.status IN ('active','partially_repaid','overdue')
    ORDER BY s.due_date, s.id LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, offset).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({
      ...row,
      principal_due: decimal(row.principal_due), interest_due: decimal(row.interest_due),
      insurance_due: decimal(row.insurance_due), annual_charge_due: decimal(row.annual_charge_due),
      total_due: decimal(row.total_due), amount_paid: decimal(row.amount_paid),
      balance_due: decimal(Math.max(0, storedKobo(row.total_due) - storedKobo(row.amount_paid))),
    })),
    meta: meta(page, perPage, Number(total?.count ?? 0)),
  }, 200, request)
}

export async function collectionsOverdue(env: Env, request: Request): Promise<Response> {
  return scheduleRows(env, request, true)
}

export async function collectionsUpcoming(env: Env, request: Request): Promise<Response> {
  return scheduleRows(env, request, false)
}

export async function settings(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'settings.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM system_settings ORDER BY group_name, key').all()
  const groups: Record<string, any[]> = {}
  for (const row of rows.results ?? []) {
    const group = String((row as any).group_name ?? 'general')
    groups[group] ??= []
    groups[group].push({
      key: (row as any).key, value: (row as any).value, type: (row as any).type,
      label: (row as any).label, description: (row as any).description,
      is_public: Boolean((row as any).is_public), updated_at: (row as any).updated_at,
    })
  }
  return json({ data: { groups, settings: rows.results ?? [] } }, 200, request)
}

export async function updateSettings(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'settings.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const incoming = Array.isArray(payload.settings)
    ? payload.settings
    : Object.entries(payload.settings ?? payload).map(([key, value]) => ({ key, value }))
  if (!Array.isArray(incoming) || incoming.length === 0) return validationError(request, { settings: ['Provide at least one setting.'] })
  const now = new Date().toISOString()
  let updated = 0
  for (const item of incoming) {
    const key = String(item.key ?? '')
    if (!key) continue
    if (key === 'live_lending_enabled' && ['1', 'true', 'yes'].includes(String(item.value).toLowerCase())) {
      return validationError(request, { live_lending_enabled: ['Live lending cannot be enabled from the API. Use the controlled deployment process.'] })
    }
    if (key === 'regulatory_status' && ['approved', 'live'].includes(String(item.value).toLowerCase())) {
      return validationError(request, { regulatory_status: ['Regulatory status cannot be changed from the API.'] })
    }
    const existing: any = await env.DB.prepare('SELECT key FROM system_settings WHERE key = ?').bind(key).first()
    if (!existing) continue
    await env.DB.prepare('UPDATE system_settings SET value = ?, updated_by = ?, updated_at = ? WHERE key = ?')
      .bind(item.value === null || item.value === undefined ? null : String(item.value), ctx.user.id, now, key).run()
    updated++
  }
  await audit(env, request, ctx.user.id, 'settings.updated', `${updated} settings updated`, { keys: incoming.map((item: any) => item.key) })
  return json({ message: `${updated} settings updated.`, data: { updated } }, 200, request)
}

export async function products(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'products.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM loan_products ORDER BY id').all()
  return json({ data: rows.results ?? [] }, 200, request)
}

function productPayload(payload: Record<string, any>, existing?: any): Record<string, any> {
  const value = (key: string, fallback: any) => payload[key] === undefined ? fallback : payload[key]
  const name = String(value('name', existing?.name ?? '')).trim()
  const slug = String(value('slug', existing?.slug ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''))).trim()
  const category = String(value('category', existing?.category ?? 'personal')).trim()
  const minAmount = Number(value('min_amount', existing?.min_amount ?? 10000))
  const maxAmount = Number(value('max_amount', existing?.max_amount ?? 500000))
  const minMonths = Number(value('min_duration_months', existing?.min_duration_months ?? 1))
  const maxMonths = Number(value('max_duration_months', existing?.max_duration_months ?? 12))
  const monthlyRate = Number(value('monthly_interest_rate', existing?.monthly_interest_rate ?? 0.06))
  const insuranceRate = Number(value('insurance_rate', existing?.insurance_rate ?? 0.05))
  const annualRate = Number(value('annual_charge_rate', existing?.annual_charge_rate ?? 0.05))
  const depositRate = Number(value('security_deposit_rate', existing?.security_deposit_rate ?? 0.1))
  const errors: Record<string, string[]> = {}
  if (name.length < 2) errors.name = ['Enter a product name.']
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) errors.slug = ['Use a lowercase slug.']
  if (!category) errors.category = ['Choose a category.']
  if (!Number.isFinite(minAmount) || minAmount <= 0) errors.min_amount = ['Enter a valid minimum.']
  if (!Number.isFinite(maxAmount) || maxAmount < minAmount) errors.max_amount = ['Maximum must be at least the minimum.']
  if (!Number.isInteger(minMonths) || minMonths < 1) errors.min_duration_months = ['Enter a valid minimum duration.']
  if (!Number.isInteger(maxMonths) || maxMonths < minMonths || maxMonths > 60) errors.max_duration_months = ['Enter a valid maximum duration.']
  for (const [key, rate] of Object.entries({ monthly_interest_rate: monthlyRate, insurance_rate: insuranceRate, annual_charge_rate: annualRate, security_deposit_rate: depositRate })) {
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) errors[key] = ['Enter a rate between 0 and 1.']
  }
  if (Object.keys(errors).length) throw Object.assign(new Error('validation'), { errors })
  return {
    name, slug, category, description: String(value('description', existing?.description ?? '')).slice(0, 2000),
    min_amount: toNaira(Math.round(minAmount * 100)), max_amount: toNaira(Math.round(maxAmount * 100)),
    min_duration_months: minMonths, max_duration_months: maxMonths,
    monthly_interest_rate: monthlyRate, insurance_rate: insuranceRate, annual_charge_rate: annualRate,
    security_deposit_rate: depositRate, is_active: payload.is_active === undefined ? (existing?.is_active ?? 1) : (payload.is_active ? 1 : 0),
  }
}

export async function storeProduct(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'products.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  let data: Record<string, any>
  try { data = productPayload(payload) } catch (error: any) { return validationError(request, error.errors ?? { product: [error.message] }) }
  const duplicate: any = await env.DB.prepare('SELECT id FROM loan_products WHERE slug = ?').bind(data.slug).first()
  if (duplicate) return validationError(request, { slug: ['That slug is already in use.'] })
  const now = new Date().toISOString()
  const row = await env.DB.prepare(`
    INSERT INTO loan_products (name, slug, category, description, min_amount, max_amount, min_duration_months, max_duration_months,
      monthly_interest_rate, insurance_rate, annual_charge_rate, security_deposit_rate, repayment_frequency, requires_guarantor, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'monthly', 0, ?, ?, ?) RETURNING *
  `).bind(
    data.name, data.slug, data.category, data.description, data.min_amount, data.max_amount, data.min_duration_months,
    data.max_duration_months, data.monthly_interest_rate, data.insurance_rate, data.annual_charge_rate, data.security_deposit_rate,
    data.is_active, now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'product.created', `Loan product ${data.name} created`, { slug: data.slug })
  return json({ message: 'Product created.', data: row }, 201, request)
}

export async function updateProduct(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'products.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM loan_products WHERE id = ?').bind(Number(id)).first()
  if (!existing) return json({ message: 'Product not found.' }, 404, request)
  const payload = await body(request)
  let data: Record<string, any>
  try { data = productPayload(payload, existing) } catch (error: any) { return validationError(request, error.errors ?? { product: [error.message] }) }
  const duplicate: any = await env.DB.prepare('SELECT id FROM loan_products WHERE slug = ? AND id != ?').bind(data.slug, existing.id).first()
  if (duplicate) return validationError(request, { slug: ['That slug is already in use.'] })
  const now = new Date().toISOString()
  const row = await env.DB.prepare(`
    UPDATE loan_products SET name = ?, slug = ?, category = ?, description = ?, min_amount = ?, max_amount = ?,
      min_duration_months = ?, max_duration_months = ?, monthly_interest_rate = ?, insurance_rate = ?,
      annual_charge_rate = ?, security_deposit_rate = ?, is_active = ?, updated_at = ? WHERE id = ? RETURNING *
  `).bind(
    data.name, data.slug, data.category, data.description, data.min_amount, data.max_amount, data.min_duration_months,
    data.max_duration_months, data.monthly_interest_rate, data.insurance_rate, data.annual_charge_rate,
    data.security_deposit_rate, data.is_active, now, existing.id,
  ).first()
  await audit(env, request, ctx.user.id, 'product.updated', `Loan product ${data.name} updated`, { slug: data.slug })
  return json({ message: 'Product updated.', data: row }, 200, request)
}

export async function toggleProduct(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'products.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM loan_products WHERE id = ?').bind(Number(id)).first()
  if (!existing) return json({ message: 'Product not found.' }, 404, request)
  const now = new Date().toISOString()
  const row = await env.DB.prepare('UPDATE loan_products SET is_active = ?, updated_at = ? WHERE id = ? RETURNING *')
    .bind(existing.is_active ? 0 : 1, now, existing.id).first()
  await audit(env, request, ctx.user.id, 'product.toggled', `Loan product ${existing.name} toggled`, { slug: existing.slug })
  return json({ message: 'Product status updated.', data: row }, 200, request)
}

export async function collectionsReport(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'reports.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const now = new Date()
  const from = url.searchParams.get('date_from') ?? `${now.toISOString().slice(0, 7)}-01`
  const to = url.searchParams.get('date_to') ?? now.toISOString().slice(0, 10)
  const schedules: any = await env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(total_due),0) AS due,
      COALESCE(SUM(amount_paid),0) AS collected, COALESCE(SUM(CASE WHEN status = 'overdue' THEN total_due ELSE 0 END),0) AS overdue
    FROM loan_schedules WHERE due_date >= ? AND due_date <= ?`).bind(from, to).first()
  const payments: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM payment_records WHERE status = 'confirmed' AND paid_at >= ? AND paid_at <= ?`)
    .bind(`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`).first()
  const channels = await env.DB.prepare(`SELECT method, COUNT(*) AS count, COALESCE(SUM(amount),0) AS amount
    FROM payment_records WHERE status = 'confirmed' AND paid_at >= ? AND paid_at <= ? GROUP BY method`)
    .bind(`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`).all()
  const daily = await env.DB.prepare(`SELECT due_date, COALESCE(SUM(total_due),0) AS due, COALESCE(SUM(amount_paid),0) AS collected
    FROM loan_schedules WHERE due_date >= ? AND due_date <= ? GROUP BY due_date ORDER BY due_date`).bind(from, to).all()
  const due = storedKobo(schedules?.due)
  const collected = storedKobo(schedules?.collected)
  return json({
    period: { from, to },
    summary: {
      due: toNaira(due), collected: toNaira(collected),
      collection_rate: due > 0 ? Number(((collected / due) * 100).toFixed(1)) : 0,
      overdue: toNaira(storedKobo(schedules?.overdue)),
      payments_recorded: Number(payments?.count ?? 0),
    },
    by_channel: (channels.results ?? []).map((row: any) => ({ method: row.method, count: Number(row.count), amount: decimal(row.amount) })),
    daily: (daily.results ?? []).map((row: any) => ({ due_date: row.due_date, due: decimal(row.due), collected: decimal(row.collected) })),
  }, 200, request)
}

export async function securityDeposits(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'deposits.manage')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(`
    SELECT d.*, l.reference AS loan_reference, l.status AS loan_status, c.reference AS customer_reference,
      TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM security_deposits d LEFT JOIN loans l ON l.id = d.loan_id LEFT JOIN customers c ON c.id = d.customer_id
    ORDER BY d.id DESC LIMIT 200
  `).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({
      ...row, amount_required: decimal(row.amount_required), amount_collected: decimal(row.amount_collected),
    })),
  }, 200, request)
}

export async function insurance(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'insurance.view')
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare(`
    SELECT i.*, l.reference AS loan_reference, c.reference AS customer_reference,
      TRIM(c.first_name || ' ' || c.last_name) AS customer_name
    FROM insurance_records i LEFT JOIN loans l ON l.id = i.loan_id LEFT JOIN customers c ON c.id = i.customer_id
    ORDER BY i.id DESC LIMIT 200
  `).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({ ...row, premium_amount: decimal(row.premium_amount), cover_amount: decimal(row.cover_amount) })),
  }, 200, request)
}


export async function staff(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'staff.view')
  if (ctx instanceof Response) return ctx
  const users = await env.DB.prepare(`
    SELECT u.id, u.name, u.email, u.phone, u.staff_code, u.status, u.two_factor_enabled, u.role_id, u.branch_id,
      u.last_login_at, u.created_at, r.slug AS role_slug, r.name AS role_name,
      b.name AS branch_name, b.code AS branch_code
    FROM users u LEFT JOIN roles r ON r.id = u.role_id LEFT JOIN branches b ON b.id = u.branch_id
    WHERE r.slug IS NULL OR r.slug != 'customer' ORDER BY u.name
  `).all()
  const roles = await env.DB.prepare(`
    SELECT r.id, r.slug, r.name, COUNT(pr.permission_id) AS permissions_count
    FROM roles r LEFT JOIN permission_role pr ON pr.role_id = r.id
    GROUP BY r.id ORDER BY r.name
  `).all()
  const permissions = await env.DB.prepare('SELECT id, slug, name, group_name FROM permissions ORDER BY group_name, name').all()
  const branches = await env.DB.prepare('SELECT * FROM branches ORDER BY name').all()
  return json({
    staff: (users.results ?? []).map((row: any) => ({
      ...row, two_factor_enabled: Boolean(row.two_factor_enabled),
      role: row.role_id ? { id: row.role_id, slug: row.role_slug, name: row.role_name } : null,
      branch: row.branch_id ? { id: row.branch_id, name: row.branch_name, code: row.branch_code } : null,
    })),
    roles: roles.results ?? [],
    permissions: permissions.results ?? [],
    branches: branches.results ?? [],
  }, 200, request)
}

export async function storeStaff(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'staff.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  const name = String(payload.name ?? '').trim()
  const email = String(payload.email ?? '').trim().toLowerCase()
  const phone = payload.phone ? String(payload.phone).trim() : null
  const roleId = Number(payload.role_id ?? 0)
  const branchId = payload.branch_id ? Number(payload.branch_id) : null
  const password = String(payload.password ?? '')
  const staffCode = payload.staff_code ? String(payload.staff_code).trim().slice(0, 40) : null
  if (name.length < 2) errors.name = ['Enter the staff name.']
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = ['Enter a valid email address.']
  if (password.length < 12) errors.password = ['Use at least 12 characters.']
  if (!roleId) errors.role_id = ['Choose a role.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const role: any = await env.DB.prepare('SELECT * FROM roles WHERE id = ?').bind(roleId).first()
  if (!role || role.slug === 'customer') return validationError(request, { role_id: ['Choose a staff role.'] })
  if (branchId) {
    const branch: any = await env.DB.prepare('SELECT id FROM branches WHERE id = ?').bind(branchId).first()
    if (!branch) return validationError(request, { branch_id: ['Choose a valid branch.'] })
  }
  const duplicate: any = await env.DB.prepare('SELECT id FROM users WHERE email = ? OR (phone IS NOT NULL AND phone = ?) OR (staff_code IS NOT NULL AND staff_code = ?)')
    .bind(email, phone, staffCode).first()
  if (duplicate) return validationError(request, { email: ['A user with this email, phone or staff code already exists.'] })
  const now = new Date().toISOString()
  const inserted: any = await env.DB.prepare(`
    INSERT INTO users (name, email, email_verified_at, password, role_id, branch_id, phone, staff_code, status, two_factor_enabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?) RETURNING id
  `).bind(name, email, now, await hashPassword(env, password), roleId, branchId, phone, staffCode, now, now).first()
  await audit(env, request, ctx.user.id, 'staff.created', `Staff account ${email} created`, { role: role.slug })
  const created: any = await env.DB.prepare('SELECT id, name, email, phone, staff_code, status, role_id, branch_id, created_at FROM users WHERE id = ?').bind(inserted.id).first()
  return json({ message: 'Staff account created.', data: { ...created, role: { id: role.id, slug: role.slug, name: role.name } } }, 201, request)
}

export async function updateStaff(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'staff.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare(`
    SELECT u.*, r.slug AS role_slug FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = ?
  `).bind(Number(id)).first()
  if (!existing || existing.role_slug === 'customer') return json({ message: 'Staff account not found.' }, 404, request)
  const payload = await body(request)
  const updates: string[] = []
  const bindings: any[] = []
  if (payload.name !== undefined) {
    if (String(payload.name).trim().length < 2) return validationError(request, { name: ['Enter the staff name.'] })
    updates.push('name = ?'); bindings.push(String(payload.name).trim())
  }
  if (payload.email !== undefined) {
    const email = String(payload.email).trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return validationError(request, { email: ['Enter a valid email address.'] })
    const duplicate: any = await env.DB.prepare('SELECT id FROM users WHERE email = ? AND id != ?').bind(email, existing.id).first()
    if (duplicate) return validationError(request, { email: ['That email is already in use.'] })
    updates.push('email = ?'); bindings.push(email)
  }
  if (payload.phone !== undefined) { updates.push('phone = ?'); bindings.push(payload.phone ? String(payload.phone).trim() : null) }
  if (payload.role_id !== undefined) {
    const role: any = await env.DB.prepare('SELECT * FROM roles WHERE id = ?').bind(Number(payload.role_id)).first()
    if (!role || role.slug === 'customer') return validationError(request, { role_id: ['Choose a staff role.'] })
    if (Number(existing.id) === Number(ctx.user.id) && existing.role_slug === 'super_admin' && role.slug !== 'super_admin') {
      return validationError(request, { role_id: ['You cannot remove your own super administrator role.'] })
    }
    updates.push('role_id = ?'); bindings.push(role.id)
  }
  if (payload.branch_id !== undefined) {
    const branchId = payload.branch_id ? Number(payload.branch_id) : null
    if (branchId) {
      const branch: any = await env.DB.prepare('SELECT id FROM branches WHERE id = ?').bind(branchId).first()
      if (!branch) return validationError(request, { branch_id: ['Choose a valid branch.'] })
    }
    updates.push('branch_id = ?'); bindings.push(branchId)
  }
  if (payload.status !== undefined) {
    if (!['active', 'suspended'].includes(String(payload.status))) return validationError(request, { status: ['Choose active or suspended.'] })
    if (String(payload.status) === 'suspended' && Number(existing.id) === Number(ctx.user.id)) {
      return validationError(request, { status: ['You cannot suspend your own account.'] })
    }
    updates.push('status = ?'); bindings.push(String(payload.status))
  }
  if (payload.password !== undefined && String(payload.password).length > 0) {
    if (String(payload.password).length < 12) return validationError(request, { password: ['Use at least 12 characters.'] })
    updates.push('password = ?'); bindings.push(await hashPassword(env, String(payload.password)))
  }
  if (!updates.length) return validationError(request, { staff: ['Nothing to update.'] })
  updates.push('updated_at = ?'); bindings.push(new Date().toISOString()); bindings.push(existing.id)
  const updated: any = await env.DB.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ? RETURNING id, name, email, phone, staff_code, status, role_id, branch_id, updated_at`)
    .bind(...bindings).first()
  await audit(env, request, ctx.user.id, 'staff.updated', `Staff account ${existing.email} updated`, { staff_id: existing.id })
  return json({ message: 'Staff account updated.', data: updated }, 200, request)
}

export async function updateRolePermissions(env: Env, request: Request, roleId: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'roles.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const role: any = await env.DB.prepare('SELECT * FROM roles WHERE id = ?').bind(Number(roleId)).first()
  if (!role) return json({ message: 'Role not found.' }, 404, request)
  if (role.slug === 'customer') return validationError(request, { role: ['Customer permissions are fixed.'] })
  const payload = await body(request)
  if (!Array.isArray(payload.permissions)) return validationError(request, { permissions: ['Provide a permissions array.'] })
  const ids: number[] = []
  for (const value of payload.permissions) {
    if (typeof value === 'number' || /^\d+$/.test(String(value))) {
      const row: any = await env.DB.prepare('SELECT id FROM permissions WHERE id = ?').bind(Number(value)).first()
      if (!row) return validationError(request, { permissions: [`Unknown permission ${value}.`] })
      ids.push(Number(row.id))
    } else {
      const row: any = await env.DB.prepare('SELECT id FROM permissions WHERE slug = ?').bind(String(value)).first()
      if (!row) return validationError(request, { permissions: [`Unknown permission ${value}.`] })
      ids.push(Number(row.id))
    }
  }
  await env.DB.prepare('DELETE FROM permission_role WHERE role_id = ?').bind(role.id).run()
  for (const permissionId of [...new Set(ids)]) {
    await env.DB.prepare('INSERT OR IGNORE INTO permission_role (permission_id, role_id) VALUES (?, ?)').bind(permissionId, role.id).run()
  }
  await audit(env, request, ctx.user.id, 'role.permissions_updated', `Permissions updated for ${role.name}`, { role: role.slug, permissions: ids.length })
  return json({ message: 'Role permissions updated.', data: { role_id: role.id, permissions: [...new Set(ids)] } }, 200, request)
}

export async function storeBranch(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'settings.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.name || String(payload.name).trim().length < 2) errors.name = ['Enter the branch name.']
  if (!payload.code || String(payload.code).trim().length < 2) errors.code = ['Enter the branch code.']
  if (Object.keys(errors).length) return validationError(request, errors)
  const duplicate: any = await env.DB.prepare('SELECT id FROM branches WHERE code = ?').bind(String(payload.code).trim()).first()
  if (duplicate) return validationError(request, { code: ['That branch code is already in use.'] })
  const now = new Date().toISOString()
  const branch = await env.DB.prepare(`
    INSERT INTO branches (name, code, address, phone, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, ?) RETURNING *
  `).bind(String(payload.name).trim().slice(0, 100), String(payload.code).trim().slice(0, 20),
    payload.address ? String(payload.address).slice(0, 255) : null, payload.phone ? String(payload.phone).slice(0, 30) : null, now, now).first()
  await audit(env, request, ctx.user.id, 'branch.created', `Branch ${payload.name} created`, { code: payload.code })
  return json({ data: branch }, 201, request)
}

export async function updateBranch(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'settings.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM branches WHERE id = ?').bind(Number(id)).first()
  if (!existing) return json({ message: 'Branch not found.' }, 404, request)
  const payload = await body(request)
  const updates: string[] = []
  const bindings: any[] = []
  if (payload.name !== undefined) { updates.push('name = ?'); bindings.push(String(payload.name).trim().slice(0, 100)) }
  if (payload.address !== undefined) { updates.push('address = ?'); bindings.push(payload.address ? String(payload.address).slice(0, 255) : null) }
  if (payload.phone !== undefined) { updates.push('phone = ?'); bindings.push(payload.phone ? String(payload.phone).slice(0, 30) : null) }
  if (payload.is_active !== undefined) { updates.push('is_active = ?'); bindings.push(payload.is_active ? 1 : 0) }
  if (!updates.length) return validationError(request, { branch: ['Nothing to update.'] })
  updates.push('updated_at = ?'); bindings.push(new Date().toISOString()); bindings.push(existing.id)
  const branch = await env.DB.prepare(`UPDATE branches SET ${updates.join(', ')} WHERE id = ? RETURNING *`).bind(...bindings).first()
  await audit(env, request, ctx.user.id, 'branch.updated', `Branch ${existing.name} updated`, { branch_id: existing.id })
  return json({ data: branch }, 200, request)
}

export async function updateCustomer(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'customers.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(Number(id)).first()
  if (!existing) return json({ message: 'Customer not found.' }, 404, request)
  const payload = await body(request)
  const updates: string[] = []
  const bindings: any[] = []
  if (payload.notes !== undefined) { updates.push('notes = ?'); bindings.push(payload.notes ? String(payload.notes).slice(0, 3000) : null) }
  if (payload.branch_id !== undefined) {
    const branchId = payload.branch_id ? Number(payload.branch_id) : null
    if (branchId) {
      const branch: any = await env.DB.prepare('SELECT id FROM branches WHERE id = ?').bind(branchId).first()
      if (!branch) return validationError(request, { branch_id: ['Choose a valid branch.'] })
    }
    updates.push('branch_id = ?'); bindings.push(branchId)
  }
  if (payload.credit_score !== undefined) {
    const score = Number(payload.credit_score)
    if (!Number.isInteger(score) || score < 0 || score > 1000) return validationError(request, { credit_score: ['Enter a score between 0 and 1000.'] })
    updates.push('credit_score = ?'); bindings.push(score)
  }
  if (payload.is_blacklisted !== undefined) { updates.push('is_blacklisted = ?'); bindings.push(payload.is_blacklisted ? 1 : 0) }
  if (!updates.length) return validationError(request, { customer: ['Nothing to update.'] })
  updates.push('updated_at = ?'); bindings.push(new Date().toISOString()); bindings.push(existing.id)
  const updated = await env.DB.prepare(`UPDATE customers SET ${updates.join(', ')} WHERE id = ? RETURNING *`).bind(...bindings).first()
  await audit(env, request, ctx.user.id, 'customer.updated_by_staff', `Customer ${existing.reference} updated`, { customer_reference: existing.reference })
  return json({ message: 'Customer record updated.', data: updated }, 200, request)
}

function maskRecipient(channel: string, email: string | null, phone: string | null): string {
  if ((channel === 'email' || channel === 'whatsapp') && email) {
    const [name, domain] = email.split('@')
    return `${name.slice(0, 2)}***@${domain ?? ''}`
  }
  if (phone) return `***${phone.slice(-4)}`
  return '***'
}

export async function messageCustomer(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'communications.send')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const customer: any = await env.DB.prepare(`
    SELECT c.*, u.email AS user_email FROM customers c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?
  `).bind(Number(id)).first()
  if (!customer) return json({ message: 'Customer not found.' }, 404, request)
  const payload = await body(request)
  const channel = String(payload.channel ?? 'in_app')
  if (!['in_app', 'email', 'sms', 'whatsapp'].includes(channel)) return validationError(request, { channel: ['Choose a valid channel.'] })
  const subject = String(payload.subject ?? '').trim().slice(0, 150)
  const message = String(payload.message ?? '').trim()
  if (subject.length < 2) return validationError(request, { subject: ['Enter a subject.'] })
  if (message.length < 10) return validationError(request, { message: ['Enter at least 10 characters.'] })
  if (channel === 'in_app') {
    await notifyCustomer(env, customer.id, 'staff_message', subject, message, { channel, staff_id: ctx.user.id })
  } else {
    const now = new Date().toISOString()
    await env.DB.prepare(`
      INSERT INTO communication_logs (customer_id, channel, template_key, recipient_masked, subject, body, status, provider, metadata, created_at, updated_at)
      VALUES (?, ?, 'staff_custom_message', ?, ?, ?, 'queued', 'staging', ?, ?, ?)
    `).bind(customer.id, channel, maskRecipient(channel, customer.user_email ?? customer.email, customer.phone),
      subject, message, JSON.stringify({ staff_id: ctx.user.id, channel }), now, now).run()
  }
  await audit(env, request, ctx.user.id, 'customer.message_sent', `Message sent to ${customer.reference}`, { channel, customer_reference: customer.reference })
  return json({ message: `Message queued via ${channel}.` }, 200, request)
}

export async function leads(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'leads.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const { page, perPage, offset } = pageParams(url)
  const status = url.searchParams.get('status')
  const where = status ? 'WHERE status = ?' : ''
  const bindings = status ? [status] : []
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM leads ${where}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`SELECT * FROM leads ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...bindings, perPage, offset).all()
  return json({
    data: (rows.results ?? []).map((row: any) => ({ ...row, consent: Boolean(row.consent), metadata: parseJson(row.metadata) })),
    meta: meta(page, perPage, Number(total?.count ?? 0)),
  }, 200, request)
}

export async function updateLead(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'leads.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(Number(id)).first()
  if (!existing) return json({ message: 'Lead not found.' }, 404, request)
  const payload = await body(request)
  const updates: string[] = []
  const bindings: any[] = []
  if (payload.status !== undefined) {
    if (!['new', 'contacted', 'qualified', 'converted', 'lost'].includes(String(payload.status))) return validationError(request, { status: ['Choose a valid lead status.'] })
    updates.push('status = ?'); bindings.push(String(payload.status))
  }
  if (payload.assigned_to !== undefined) { updates.push('assigned_to = ?'); bindings.push(payload.assigned_to ? Number(payload.assigned_to) : null) }
  if (payload.summary !== undefined) { updates.push('summary = ?'); bindings.push(payload.summary ? String(payload.summary).slice(0, 2000) : null) }
  if (payload.metadata !== undefined) { updates.push('metadata = ?'); bindings.push(payload.metadata ? JSON.stringify(payload.metadata) : null) }
  if (!updates.length) return validationError(request, { lead: ['Nothing to update.'] })
  updates.push('updated_at = ?'); bindings.push(new Date().toISOString()); bindings.push(existing.id)
  const updated = await env.DB.prepare(`UPDATE leads SET ${updates.join(', ')} WHERE id = ? RETURNING *`).bind(...bindings).first()
  await audit(env, request, ctx.user.id, 'lead.updated', `Lead ${existing.reference} updated`, { reference: existing.reference })
  return json({ message: 'Lead updated.', data: updated }, 200, request)
}

export async function communications(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'communications.view')
  if (ctx instanceof Response) return ctx
  const templates = await env.DB.prepare('SELECT * FROM message_templates ORDER BY name').all()
  const logs = await env.DB.prepare('SELECT * FROM communication_logs ORDER BY id DESC LIMIT 50').all()
  const counts: any = await env.DB.prepare(`SELECT status, COUNT(*) AS count FROM communication_logs GROUP BY status`).all()
  return json({
    data: {
      templates: templates.results ?? [],
      recent_logs: (logs.results ?? []).map((row: any) => ({ ...row, metadata: parseJson(row.metadata) })),
      counts: counts.results ?? [],
    },
  }, 200, request)
}

export async function updateTemplate(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'communications.send')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const existing: any = await env.DB.prepare('SELECT * FROM message_templates WHERE id = ?').bind(Number(id)).first()
  if (!existing) return json({ message: 'Template not found.' }, 404, request)
  const payload = await body(request)
  const subject = payload.subject === undefined ? existing.subject : (payload.subject ? String(payload.subject).slice(0, 200) : null)
  const templateBody = payload.body === undefined ? existing.body : String(payload.body)
  if (!templateBody || templateBody.length < 5) return validationError(request, { body: ['Enter the template body.'] })
  const active = payload.is_active === undefined ? existing.is_active : (payload.is_active ? 1 : 0)
  const updated = await env.DB.prepare('UPDATE message_templates SET subject = ?, body = ?, is_active = ?, updated_at = ? WHERE id = ? RETURNING *')
    .bind(subject, templateBody, active, new Date().toISOString(), existing.id).first()
  await audit(env, request, ctx.user.id, 'communication.template_updated', `Template ${existing.key} updated`, { key: existing.key })
  return json({ message: 'Template updated.', data: updated }, 200, request)
}

export async function broadcast(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'communications.send')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const channel = String(payload.channel ?? 'in_app')
  if (!['in_app', 'email', 'sms', 'whatsapp'].includes(channel)) return validationError(request, { channel: ['Choose a valid channel.'] })
  const subject = String(payload.subject ?? '').trim().slice(0, 150)
  const message = String(payload.message ?? '').trim()
  if (subject.length < 2) return validationError(request, { subject: ['Enter a subject.'] })
  if (message.length < 10) return validationError(request, { message: ['Enter at least 10 characters.'] })
  const audience = String(payload.audience ?? 'all')
  if (!['all', 'kyc_verified', 'active_loans'].includes(audience)) return validationError(request, { audience: ['Choose a valid audience.'] })
  const where = audience === 'kyc_verified'
    ? "WHERE c.kyc_status = 'verified'"
    : audience === 'active_loans'
      ? "WHERE EXISTS (SELECT 1 FROM loans l WHERE l.customer_id = c.id AND l.status IN ('active','partially_repaid','overdue'))"
      : ''
  const rows = await env.DB.prepare(`
    SELECT c.id, c.reference, c.phone, u.email FROM customers c LEFT JOIN users u ON u.id = c.user_id ${where} ORDER BY c.id LIMIT 500
  `).all()
  const recipients = rows.results ?? []
  const now = new Date().toISOString()
  let queued = 0
  for (const recipient of recipients) {
    if (channel === 'in_app') {
      await notifyCustomer(env, Number((recipient as any).id), 'broadcast', subject, message, { audience })
    } else {
      await env.DB.prepare(`
        INSERT INTO communication_logs (customer_id, channel, template_key, recipient_masked, subject, body, status, provider, metadata, created_at, updated_at)
        VALUES (?, ?, 'broadcast', ?, ?, ?, 'queued', 'staging', ?, ?, ?)
      `).bind((recipient as any).id, channel, maskRecipient(channel, (recipient as any).email, (recipient as any).phone),
        subject, message, JSON.stringify({ audience, staff_id: ctx.user.id }), now, now).run()
    }
    queued++
  }
  try {
    await env.EVENTS.send({ type: 'communication.broadcast', channel, audience, recipients: queued, subject, at: now })
  } catch {
    // The log rows remain queued even if the queue binding is unavailable.
  }
  await audit(env, request, ctx.user.id, 'communication.broadcast', `Broadcast queued to ${queued} customers`, { channel, audience, recipients: queued })
  return json({ message: `Broadcast queued for ${queued} customers.`, data: { queued, channel, audience, provider: 'staging' } }, 201, request)
}
