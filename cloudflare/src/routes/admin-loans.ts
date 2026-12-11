import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid, findSession } from '../auth/session'
import { isAdminUser, loadUser } from '../auth/users'
import { customerBankingContext, refreshAccount, recordTransaction, verifyPin } from './banking'
import { ensureLedgerAccount, ledgerBalance, ledgerPost } from '../banking/ledger'
import { presentApplication, presentLoan, presentPayment, presentSchedule, toKobo, toNaira } from '../banking/present'
import { notifyCustomer } from '../notifications'

const LOANS_RECEIVABLE = 'platform:loans_receivable'
const INTEREST_INCOME = 'platform:interest_income'
const INSURANCE_INCOME = 'platform:insurance_income'
const ANNUAL_INCOME = 'platform:annual_charge_income'
const DEPOSITS_HELD = 'platform:security_deposits'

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

async function adminContext(env: Env, request: Request, permission: string): Promise<any | Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  if (!(user.permissions ?? []).includes(permission)) return json({ message: 'Forbidden.' }, 403, request)
  return { session, user }
}

function storedKobo(value: unknown): number {
  const raw = String(value ?? '0')
  if (!/^\d+(\.\d+)?$/.test(raw)) return 0
  const [whole, fraction = ''] = raw.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2))
}

function asJson(value: unknown): any {
  if (!value) return null
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return null }
}

async function depositWithheld(env: Env): Promise<boolean> {
  try {
    const row: any = await env.DB.prepare("SELECT value FROM system_settings WHERE key = 'deposit_withheld_from_principal'").first()
    if (!row) return true
    return !['0', 'false', 'no'].includes(String(row.value).toLowerCase())
  } catch {
    return true
  }
}

const PENDING = ['submitted', 'pending_kyc', 'under_review', 'info_required']

export async function applications(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'applications.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const status = url.searchParams.get('status')
  const category = url.searchParams.get('category')
  const search = url.searchParams.get('search')
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(100, Math.max(5, Number(url.searchParams.get('per_page') ?? 25)))

  const where: string[] = []
  const bindings: any[] = []
  if (status === 'pending') {
    where.push(`a.status IN (${PENDING.map(() => '?').join(',')})`)
    bindings.push(...PENDING)
  } else if (status) {
    where.push('a.status = ?')
    bindings.push(status)
  }
  if (category) { where.push('a.category = ?'); bindings.push(category) }
  if (search) {
    where.push("(a.reference LIKE ? OR TRIM(c.first_name || ' ' || c.last_name) LIKE ? OR c.reference LIKE ?)")
    const term = `%${search}%`
    bindings.push(term, term, term)
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM loan_applications a LEFT JOIN customers c ON c.id = a.customer_id ${clause}`)
    .bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT a.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name,
      c.phone AS customer_phone, c.kyc_status AS customer_kyc_status
    FROM loan_applications a LEFT JOIN customers c ON c.id = a.customer_id
    ${clause} ORDER BY a.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, (page - 1) * perPage).all()

  return json({
    data: (rows.results ?? []).map(presentApplication),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)), per_page: perPage, total: Number(total?.count ?? 0) },
  }, 200, request)
}

export async function application(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'applications.view')
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare(`
    SELECT a.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name,
      c.phone AS customer_phone, c.kyc_status AS customer_kyc_status, c.user_id AS customer_user_id
    FROM loan_applications a LEFT JOIN customers c ON c.id = a.customer_id WHERE a.id = ?
  `).bind(Number(id)).first()
  if (!row) return json({ message: 'Application not found.' }, 404, request)
  const approvals = await env.DB.prepare('SELECT * FROM loan_approvals WHERE loan_application_id = ? ORDER BY id').bind(row.id).all()
  return json({
    data: { ...presentApplication(row), approvals: approvals.results ?? [] },
  }, 200, request)
}

export async function approveApplication(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'applications.approve')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const row: any = await env.DB.prepare(`
    SELECT a.*, c.kyc_status AS customer_kyc_status FROM loan_applications a
    LEFT JOIN customers c ON c.id = a.customer_id WHERE a.id = ?
  `).bind(Number(id)).first()
  if (!row) return json({ message: 'Application not found.' }, 404, request)
  if (!PENDING.includes(row.status)) return validationError(request, { status: ['Only pending applications can be approved.'] })
  if (row.customer_kyc_status !== 'verified') return validationError(request, { kyc: ['KYC must be verified before approval.'] })
  if (row.assigned_officer_id && Number(row.assigned_officer_id) === Number(ctx.user.id)) {
    return validationError(request, { approver: ['Maker-checker control: the assigned officer cannot approve this application.'] })
  }

  const now = new Date().toISOString()
  await env.DB.prepare("UPDATE loan_applications SET status = 'awaiting_acceptance', decision_at = ?, decision_notes = ?, updated_at = ? WHERE id = ?")
    .bind(now, payload.notes ?? null, now, row.id).run()
  await env.DB.prepare('INSERT INTO loan_approvals (loan_application_id, level, approver_id, decision, notes, decided_at, created_at, updated_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, ctx.user.id, 'approved', payload.notes ?? null, now, now, now).run()
  await audit(env, request, ctx.user.id, 'application.approved', `Application ${row.reference} approved`, { reference: row.reference })
  await notifyCustomer(env, row.customer_id, 'loan', 'Application approved', `Application ${row.reference} was approved and is awaiting your acceptance.`, { application_id: row.id, reference: row.reference })
  const updated = await env.DB.prepare('SELECT * FROM loan_applications WHERE id = ?').bind(row.id).first()
  return json({ message: 'Application approved and awaiting customer acceptance.', data: updated }, 200, request)
}

export async function rejectApplication(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'applications.approve')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const reason = String(payload.reason ?? '').trim()
  if (reason.length < 10) return validationError(request, { reason: ['Give a rejection reason of at least 10 characters.'] })
  const row: any = await env.DB.prepare('SELECT * FROM loan_applications WHERE id = ?').bind(Number(id)).first()
  if (!row) return json({ message: 'Application not found.' }, 404, request)
  if (!PENDING.includes(row.status)) return validationError(request, { status: ['Only pending applications can be rejected.'] })

  const now = new Date().toISOString()
  await env.DB.prepare("UPDATE loan_applications SET status = 'rejected', decision_at = ?, rejection_reason = ?, updated_at = ? WHERE id = ?")
    .bind(now, reason, now, row.id).run()
  await env.DB.prepare('INSERT INTO loan_approvals (loan_application_id, level, approver_id, decision, notes, decided_at, created_at, updated_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, ctx.user.id, 'rejected', reason, now, now, now).run()
  await audit(env, request, ctx.user.id, 'application.rejected', `Application ${row.reference} rejected`, { reference: row.reference, reason })
  const updated = await env.DB.prepare('SELECT * FROM loan_applications WHERE id = ?').bind(row.id).first()
  return json({ message: 'Application rejected.', data: updated }, 200, request)
}

export async function loans(env: Env, request: Request): Promise<Response> {
  const ctx = await adminContext(env, request, 'loans.view')
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const status = url.searchParams.get('status')
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(100, Math.max(5, Number(url.searchParams.get('per_page') ?? 25)))
  const where: string[] = []
  const bindings: any[] = []
  if (status) { where.push('l.status = ?'); bindings.push(status) }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total: any = await env.DB.prepare(`SELECT COUNT(*) AS count FROM loans l ${clause}`).bind(...bindings).first()
  const rows = await env.DB.prepare(`
    SELECT l.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name
    FROM loans l LEFT JOIN customers c ON c.id = l.customer_id ${clause}
    ORDER BY l.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, perPage, (page - 1) * perPage).all()
  return json({
    data: (rows.results ?? []).map(presentLoan),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)), per_page: perPage, total: Number(total?.count ?? 0) },
  }, 200, request)
}

export async function loan(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'loans.view')
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare(`
    SELECT l.*, c.reference AS customer_reference, TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_name,
      c.kyc_status AS customer_kyc_status
    FROM loans l LEFT JOIN customers c ON c.id = l.customer_id WHERE l.id = ?
  `).bind(Number(id)).first()
  if (!row) return json({ message: 'Loan not found.' }, 404, request)
  const schedules = await env.DB.prepare('SELECT * FROM loan_schedules WHERE loan_id = ? ORDER BY installment_no').bind(row.id).all()
  const payments = await env.DB.prepare('SELECT * FROM payment_records WHERE loan_id = ? ORDER BY id DESC').bind(row.id).all()
  const deposit = await env.DB.prepare('SELECT * FROM security_deposits WHERE loan_id = ?').bind(row.id).first()
  return json({
    data: {
      ...presentLoan(row),
      schedules: (schedules.results ?? []).map(presentSchedule),
      payments: (payments.results ?? []).map(presentPayment),
      security_deposit: deposit ?? null,
    },
  }, 200, request)
}

export async function disburse(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'loans.disburse')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!payload.disbursement_reference || String(payload.disbursement_reference).length > 100) {
    return validationError(request, { disbursement_reference: ['A disbursement reference is required.'] })
  }
  if (payload.confirm !== true && payload.confirm !== 'accepted') {
    return validationError(request, { confirm: ['Confirm the disbursement.'] })
  }
  const row: any = await env.DB.prepare(`
    SELECT l.*, c.kyc_status AS customer_kyc_status, a.agreement_accepted_at, a.status AS application_status, a.reference AS application_reference
    FROM loans l LEFT JOIN customers c ON c.id = l.customer_id
    LEFT JOIN loan_applications a ON a.id = l.loan_application_id WHERE l.id = ?
  `).bind(Number(id)).first()
  if (!row) return json({ message: 'Loan not found.' }, 404, request)
  if (row.status !== 'awaiting_disbursement') return validationError(request, { status: ['This loan is not awaiting disbursement.'] })
  if (!row.agreement_accepted_at) return validationError(request, { agreement: ['The customer has not accepted the loan agreement.'] })
  if (row.customer_kyc_status !== 'verified') return validationError(request, { kyc: ['KYC must be verified before disbursement.'] })
  if (row.approved_by && Number(row.approved_by) === Number(ctx.user.id)) {
    return validationError(request, { approver: ['Maker-checker control: the approver cannot also disburse this loan.'] })
  }

  const principal = storedKobo(row.principal)
  const withheld = await depositWithheld(env)
  const required = storedKobo(row.security_deposit_amount)
  const deposit = withheld && required > 0 ? required : 0
  const net = principal - deposit
  const now = new Date().toISOString()

  await ensureLedgerAccount(env, LOANS_RECEIVABLE, 'Loan principal receivable', 'asset', 'debit')
  await ensureLedgerAccount(env, DEPOSITS_HELD, 'Refundable security deposits held', 'liability', 'credit')
  try {
    await ledgerPost(env, {
      idempotency_key: `loan-disbursement:${row.id}`,
      reference: `DIS-${row.reference}`,
      type: 'loan_disbursement',
      description: `Disbursement for loan ${row.reference}`,
      lines: [
        { account_id: LOANS_RECEIVABLE, direction: 'debit', amount_kobo: principal, memo: `Loan receivable ${row.reference}` },
        { account_id: `wallet:${row.customer_id}`, direction: 'credit', amount_kobo: net, memo: 'Disbursement to borrower' },
        ...(deposit > 0 ? [{ account_id: DEPOSITS_HELD, direction: 'credit', amount_kobo: deposit, memo: 'Refundable security deposit held' }] : []),
      ],
      metadata: { loan_id: row.id, loan_reference: row.reference, demo: true, environment: 'staging' },
    })
  } catch (error: any) {
    return validationError(request, { disbursement: [error.message ?? 'Ledger posting failed.'] })
  }

  await env.DB.prepare(`UPDATE loans SET status = 'active', amount_disbursed = ?, disbursed_by = ?, disbursement_reference = ?,
      disbursed_at = ?, outstanding_balance = total_repayment, environment = 'staging', updated_at = ? WHERE id = ?`)
    .bind(row.principal, ctx.user.id, String(payload.disbursement_reference), now, now, row.id).run()
  await env.DB.prepare("UPDATE loan_applications SET status = 'active', updated_at = ? WHERE id = ?").bind(now, row.loan_application_id).run()

  const existingDeposit: any = await env.DB.prepare('SELECT * FROM security_deposits WHERE loan_id = ?').bind(row.id).first()
  if (existingDeposit) {
    await env.DB.prepare("UPDATE security_deposits SET amount_collected = amount_required, status = 'held', collected_at = ?, updated_at = ? WHERE id = ?")
      .bind(now, now, existingDeposit.id).run()
  } else {
    await env.DB.prepare(`INSERT INTO security_deposits (reference, loan_id, customer_id, amount_required, amount_collected, status, collected_at, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'held', ?, ?, ?, ?)`)
      .bind(`BSD-${row.reference}`, row.id, row.customer_id, row.security_deposit_amount, toNaira(deposit), now, 'Withheld from principal', now, now).run()
  }

  const account: any = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(row.customer_id).first()
  if (account) {
    const refreshed = await refreshAccount(env, account)
    await env.DB.prepare(`INSERT OR IGNORE INTO sandbox_transactions
      (account_id, reference, idempotency_key, type, direction, amount, fee, balance_after, status, narration, metadata, created_at, updated_at)
      VALUES (?, ?, ?, 'loan_disbursement', 'credit', ?, '0.00', ?, 'completed', ?, ?, ?, ?)`)
      .bind(account.id, `DIS-${row.reference}`, `loan-disbursement:${row.id}:wallet`, toNaira(net),
        toNaira(storedKobo(refreshed.available_balance)), `Loan disbursement ${row.reference}`,
        JSON.stringify({ loan_id: row.id, demo: true }), now, now).run()
  }

  await audit(env, request, ctx.user.id, 'loan.disbursed', `Loan ${row.reference} disbursed`, {
    reference: row.reference, disbursement_reference: String(payload.disbursement_reference),
  })
  await notifyCustomer(env, row.customer_id, 'loan', 'Loan disbursed', `Loan ${row.reference} is active. Your first repayment is due ${row.first_due_date ?? 'soon'}.`, { loan_id: row.id, reference: row.reference })
  const updated = await env.DB.prepare('SELECT * FROM loans WHERE id = ?').bind(row.id).first()
  return json({ message: 'Loan disbursed and posted to the ledger.', data: presentLoan(updated) }, 200, request)
}

export async function repay(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const loanRow: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!loanRow) return json({ message: 'Loan not found.' }, 404, request)
  if (!['active', 'partially_repaid', 'overdue'].includes(loanRow.status)) return validationError(request, { loan: ['Only active loans can receive repayments.'] })
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  let amount: number
  try { amount = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  const outstanding = storedKobo(loanRow.outstanding_balance)
  if (amount > outstanding) return validationError(request, { amount: [`Payment exceeds the outstanding balance of ₦${toNaira(outstanding)}.`] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const existing: any = await env.DB.prepare('SELECT * FROM payment_records WHERE idempotency_key = ?').bind(`sandbox:repay:${idempotency}`).first()
  if (existing) {
    const transaction = await env.DB.prepare('SELECT * FROM sandbox_transactions WHERE idempotency_key = ?').bind(`loan-repay:${idempotency}`).first()
    return json({ message: 'This sandbox loan repayment was already recorded.', data: { payment: existing, transaction } }, 200, request)
  }
  if ((await ledgerBalance(env, `wallet:${ctx.customer.id}`)) < amount) return validationError(request, { amount: ['Insufficient sandbox balance.'] })

  await ensureLedgerAccount(env, LOANS_RECEIVABLE, 'Loan principal receivable', 'asset', 'debit')
  await ensureLedgerAccount(env, INTEREST_INCOME, 'Loan interest income', 'income', 'credit')
  await ensureLedgerAccount(env, INSURANCE_INCOME, 'Loan insurance income', 'income', 'credit')
  await ensureLedgerAccount(env, ANNUAL_INCOME, 'Loan annual charge income', 'income', 'credit')

  const schedules = await env.DB.prepare("SELECT * FROM loan_schedules WHERE loan_id = ? AND status IN ('pending','partial','overdue') ORDER BY due_date, installment_no").bind(loanRow.id).all()
  const order = ['interest', 'insurance', 'annual_charge', 'principal'] as const
  const allocations: Record<string, number> = { interest: 0, insurance: 0, annual_charge: 0, principal: 0 }
  const allocationRows: Array<{ schedule: number; component: string; amount: number }> = []
  let remaining = amount
  const now = new Date().toISOString()

  for (const schedule of schedules.results ?? []) {
    if (remaining <= 0) break
    const due = storedKobo(schedule.total_due)
    const paid = storedKobo(schedule.amount_paid)
    let dueLeft = due - paid
    if (dueLeft <= 0) continue
    const apply = Math.min(remaining, dueLeft)
    let cursor = paid
    let applied = 0
    for (const component of order) {
      if (apply <= applied) break
      const column = `${component}_due`
      const componentDue = storedKobo((schedule as any)[column])
      const componentPaid = Math.max(0, Math.min(componentDue, cursor))
      cursor -= componentPaid
      const componentLeft = componentDue - componentPaid
      if (componentLeft <= 0) continue
      const componentApply = Math.min(componentLeft, apply - applied)
      if (componentApply <= 0) continue
      allocations[component] += componentApply
      applied += componentApply
      allocationRows.push({ schedule: schedule.id, component, amount: componentApply })
    }
    if (applied < apply) {
      allocations.principal += apply - applied
      allocationRows.push({ schedule: schedule.id, component: 'principal', amount: apply - applied })
    }
    const newPaid = paid + apply
    await env.DB.prepare('UPDATE loan_schedules SET amount_paid = ?, status = ?, paid_at = ?, updated_at = ? WHERE id = ?')
      .bind(toNaira(newPaid), newPaid >= due ? 'paid' : 'partial', newPaid >= due ? now : null, now, schedule.id).run()
    remaining -= apply
  }

  if (remaining !== 0) return validationError(request, { amount: ['The repayment could not be allocated to the loan schedule.'] })
  const totalPaid = storedKobo(loanRow.total_paid) + amount
  const totalRepayment = storedKobo(loanRow.total_repayment)
  const newOutstanding = Math.max(0, totalRepayment - totalPaid)
  const completed = newOutstanding === 0

  const reference = `BSPAY-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const receipt = `RCP-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const paymentReference = `sandbox:repay:${idempotency}`
  const paymentShell: any = await env.DB.prepare(`INSERT INTO payment_records
      (loan_id, customer_id, reference, idempotency_key, amount, method, status, provider, paid_at, confirmed_by, confirmed_at, receipt_number, notes, metadata, is_test, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'sandbox_wallet', 'confirmed', 'sandbox', ?, ?, ?, ?, ?, ?, 1, ?, ?) RETURNING *`)
    .bind(loanRow.id, ctx.customer.id, reference, paymentReference, toNaira(amount), now, ctx.user.id, now, receipt,
      payload.note ?? 'Paid from sandbox wallet', JSON.stringify({ recorded_via: 'customer', demo: true }), now, now).first()

  for (const row of allocationRows) {
    await env.DB.prepare('INSERT INTO repayment_allocations (payment_record_id, loan_schedule_id, component, amount, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(paymentShell.id, row.schedule, row.component, toNaira(row.amount), now, now).run()
  }

  const lines = [{ account_id: `wallet:${ctx.customer.id}`, direction: 'debit', amount_kobo: amount, memo: `Repayment ${reference}` }]
  const mapping: Array<[string, string]> = [
    ['principal', LOANS_RECEIVABLE], ['interest', INTEREST_INCOME],
    ['insurance', INSURANCE_INCOME], ['annual_charge', ANNUAL_INCOME],
  ]
  for (const [component, account] of mapping) {
    if (allocations[component] > 0) {
      lines.push({ account_id: account, direction: 'credit', amount_kobo: allocations[component], memo: component } as any)
    }
  }
  let posting: any
  try {
    posting = await ledgerPost(env, {
      idempotency_key: `payment:${idempotency}`,
      reference,
      type: 'loan_repayment',
      description: `Repayment for loan ${loanRow.reference}`,
      lines,
      metadata: { loan_id: loanRow.id, payment_reference: reference, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger posting failed.'] })
  }
  const payment: any = await env.DB.prepare('UPDATE payment_records SET ledger_entry_id = ?, updated_at = ? WHERE id = ? RETURNING *')
    .bind(posting.entry?.id ?? null, now, paymentShell.id).first()

  await env.DB.prepare(`UPDATE loans SET total_paid = ?, outstanding_balance = ?, status = ?, closed_at = ?, updated_at = ? WHERE id = ?`)
    .bind(toNaira(totalPaid), toNaira(newOutstanding), completed ? 'completed' : 'partially_repaid', completed ? now : null, now, loanRow.id).run()
  await env.DB.prepare(`INSERT INTO loan_transactions (loan_id, customer_id, type, amount, reference, idempotency_key, provider, status, posted_by, posted_at, metadata, created_at, updated_at)
    VALUES (?, ?, 'repayment', ?, ?, ?, 'sandbox', 'posted', ?, ?, ?, ?, ?)`)
    .bind(loanRow.id, ctx.customer.id, toNaira(amount), `LTX-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      `payment-transaction:${payment.id}`, ctx.user.id, now, JSON.stringify({ payment_reference: reference }), now, now).run()
  if (completed) {
    await env.DB.prepare("UPDATE security_deposits SET status = 'refund_pending', updated_at = ? WHERE loan_id = ? AND status = 'held'").bind(now, loanRow.id).run()
  }

  const account = await refreshAccount(env, ctx.account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference, idempotency_key: `loan-repay:${idempotency}`,
    type: 'loan_repayment', direction: 'debit', amount: toNaira(amount), balance_after: account.available_balance,
    narration: `Loan repayment ${loanRow.reference}`, counterparty_name: `Loan ${loanRow.reference}`,
    metadata: { loan_id: loanRow.id, payment_reference: reference, demo: true }, created_at: now,
  })
  await audit(env, request, ctx.user.id, 'loan.repayment', `Loan repayment ${reference}`, { reference, amount: toNaira(amount), loan: loanRow.reference })
  await notifyCustomer(env, ctx.customer.id, 'payment', 'Payment received', `We recorded ₦${toNaira(amount)} against loan ${loanRow.reference}. Receipt: ${receipt}.`, { reference, receipt, loan: loanRow.reference })
  const fresh = await env.DB.prepare('SELECT * FROM loans WHERE id = ?').bind(loanRow.id).first()
  return json({
    message: 'Loan repayment confirmed from your sandbox wallet.',
    data: { payment: presentPayment(payment), transaction, loan: presentLoan(fresh), allocations },
  }, 201, request)
}


export async function reversePayment(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'payments.reverse')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const reason = String(payload.reason ?? 'Payment reversal').trim().slice(0, 500)
  const payment: any = await env.DB.prepare('SELECT * FROM payment_records WHERE id = ?').bind(Number(id)).first()
  if (!payment) return json({ message: 'Payment not found.' }, 404, request)
  if (payment.status === 'reversed') return json({ message: 'This payment has already been reversed.', data: { payment: presentPayment(payment) } }, 200, request)
  if (payment.status !== 'confirmed') return validationError(request, { payment: ['Only confirmed payments can be reversed.'] })
  const loan: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ?').bind(payment.loan_id).first()
  if (!loan) return json({ message: 'Loan not found for this payment.' }, 404, request)

  const amount = storedKobo(payment.amount)
  const allocations = await env.DB.prepare('SELECT * FROM repayment_allocations WHERE payment_record_id = ?').bind(payment.id).all()
  const componentTotals: Record<string, number> = { principal: 0, interest: 0, insurance: 0, annual_charge: 0 }
  const now = new Date().toISOString()

  for (const allocation of allocations.results ?? []) {
    const component = String(allocation.component)
    const value = storedKobo(allocation.amount)
    componentTotals[component] = (componentTotals[component] ?? 0) + value
    const schedule: any = await env.DB.prepare('SELECT * FROM loan_schedules WHERE id = ?').bind(allocation.loan_schedule_id).first()
    if (!schedule) continue
    const due = storedKobo(schedule.total_due)
    const newPaid = Math.max(0, storedKobo(schedule.amount_paid) - value)
    const status = newPaid <= 0 ? 'pending' : newPaid >= due ? 'paid' : 'partial'
    await env.DB.prepare('UPDATE loan_schedules SET amount_paid = ?, status = ?, paid_at = ?, updated_at = ? WHERE id = ?')
      .bind(toNaira(newPaid), status, status === 'paid' ? schedule.paid_at ?? now : null, now, schedule.id).run()
  }

  const mapping: Array<[string, string]> = [
    ['principal', LOANS_RECEIVABLE], ['interest', INTEREST_INCOME],
    ['insurance', INSURANCE_INCOME], ['annual_charge', ANNUAL_INCOME],
  ]
  await ensureLedgerAccount(env, LOANS_RECEIVABLE, 'Loan principal receivable', 'asset', 'debit')
  if (componentTotals.interest) await ensureLedgerAccount(env, INTEREST_INCOME, 'Loan interest income', 'income', 'credit')
  if (componentTotals.insurance) await ensureLedgerAccount(env, INSURANCE_INCOME, 'Loan insurance income', 'income', 'credit')
  if (componentTotals.annual_charge) await ensureLedgerAccount(env, ANNUAL_INCOME, 'Loan annual charge income', 'income', 'credit')

  const lines = [{ account_id: `wallet:${payment.customer_id}`, direction: 'credit', amount_kobo: amount, memo: `Reversal ${payment.reference}` }]
  let allocated = 0
  for (const [component, account] of mapping) {
    if (componentTotals[component] > 0) {
      lines.push({ account_id: account, direction: 'debit', amount_kobo: componentTotals[component], memo: component } as any)
      allocated += componentTotals[component]
    }
  }
  if (allocated < amount) {
    lines.push({ account_id: LOANS_RECEIVABLE, direction: 'debit', amount_kobo: amount - allocated, memo: 'Unallocated principal' } as any)
  }

  try {
    await ledgerPost(env, {
      idempotency_key: `payment-reversal:${payment.id}`, reference: `${payment.reference}-REV`, type: 'payment_reversal',
      description: `Reversal of ${payment.reference}`, lines,
      metadata: { payment_id: payment.id, loan_id: loan.id, reason, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { payment: [error.message ?? 'Ledger reversal failed.'] })
  }

  const totalPaid = Math.max(0, storedKobo(loan.total_paid) - amount)
  const outstanding = Math.min(storedKobo(loan.total_repayment), storedKobo(loan.outstanding_balance) + amount)
  const status = outstanding <= 0 ? 'completed' : totalPaid > 0 ? 'partially_repaid' : 'active'
  await env.DB.prepare('UPDATE loans SET total_paid = ?, outstanding_balance = ?, status = ?, closed_at = ?, updated_at = ? WHERE id = ?')
    .bind(toNaira(totalPaid), toNaira(outstanding), status, status === 'completed' ? loan.closed_at ?? now : null, now, loan.id).run()
  if (status !== 'completed') {
    await env.DB.prepare("UPDATE security_deposits SET status = 'held', updated_at = ? WHERE loan_id = ? AND status = 'refund_pending'").bind(now, loan.id).run()
  }
  await env.DB.prepare('UPDATE payment_records SET status = ?, reversed_at = ?, notes = ?, updated_at = ? WHERE id = ?')
    .bind('reversed', now, `${payment.notes ?? ''} | Reversed: ${reason}`.trim(), now, payment.id).run()
  await env.DB.prepare(`INSERT INTO loan_transactions (loan_id, customer_id, type, amount, reference, idempotency_key, provider, status, posted_by, posted_at, notes, metadata, created_at, updated_at)
    VALUES (?, ?, 'payment_reversal', ?, ?, ?, 'sandbox', 'posted', ?, ?, ?, ?, ?, ?)`)
    .bind(loan.id, payment.customer_id, toNaira(amount), `LTX-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      `payment-reversal:${payment.id}`, ctx.user.id, now, reason, JSON.stringify({ payment_reference: payment.reference }), now, now).run()

  const account: any = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(payment.customer_id).first()
  let transaction: any = null
  if (account) {
    const refreshed = await refreshAccount(env, account)
    transaction = await recordTransaction(env, {
      account_id: account.id, reference: `${payment.reference}-REV`, idempotency_key: `payment-reversal:${payment.id}:wallet`,
      type: 'loan_repayment_reversal', direction: 'credit', amount: toNaira(amount), balance_after: refreshed.available_balance,
      narration: `Reversal of loan repayment ${payment.reference}`, metadata: { payment_id: payment.id, loan_id: loan.id, reason, demo: true },
      created_at: now,
    })
    await env.DB.prepare('UPDATE payment_records SET reversal_transaction_id = ? WHERE id = ?').bind(transaction.id, payment.id).run()
  }
  await audit(env, request, ctx.user.id, 'payment.reversed', `Payment ${payment.reference} reversed`, { reference: payment.reference, reason, amount: toNaira(amount) })
  const updatedPayment: any = await env.DB.prepare('SELECT * FROM payment_records WHERE id = ?').bind(payment.id).first()
  const updatedLoan: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ?').bind(loan.id).first()
  return json({
    message: 'Payment reversed and the ledger restored.',
    data: { payment: presentPayment(updatedPayment), loan: presentLoan(updatedLoan), transaction, component_totals: componentTotals },
  }, 200, request)
}

export async function refundDeposit(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await adminContext(env, request, 'deposits.manage')
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const loan: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ?').bind(Number(id)).first()
  if (!loan) return json({ message: 'Loan not found.' }, 404, request)
  if (loan.status !== 'completed') return validationError(request, { loan: ['Only completed loans can release the security deposit.'] })
  const deposit: any = await env.DB.prepare('SELECT * FROM security_deposits WHERE loan_id = ?').bind(loan.id).first()
  if (!deposit) return json({ message: 'Security deposit not found.' }, 404, request)
  if (deposit.status === 'refunded') return json({ message: 'This security deposit was already refunded.' }, 200, request)
  if (!['held', 'refund_pending'].includes(deposit.status)) return validationError(request, { deposit: ['This security deposit is not available for refund.'] })

  const amount = storedKobo(deposit.amount_collected)
  if (amount <= 0) return validationError(request, { deposit: ['There is no collected deposit to refund.'] })
  await ensureLedgerAccount(env, DEPOSITS_HELD, 'Refundable security deposits held', 'liability', 'credit')
  const reference = `SDR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const now = new Date().toISOString()
  try {
    await ledgerPost(env, {
      idempotency_key: `deposit-refund:${deposit.id}`, reference, type: 'security_deposit_refund',
      description: `Security deposit refund ${deposit.reference}`,
      lines: [
        { account_id: DEPOSITS_HELD, direction: 'debit', amount_kobo: amount, memo: 'Release deposit liability' },
        { account_id: `wallet:${loan.customer_id}`, direction: 'credit', amount_kobo: amount, memo: 'Refund to customer' },
      ],
      metadata: { deposit_id: deposit.id, loan_id: loan.id, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { deposit: [error.message ?? 'Ledger refund failed.'] })
  }
  const account: any = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(loan.customer_id).first()
  let transaction: any = null
  if (account) {
    const refreshed = await refreshAccount(env, account)
    transaction = await recordTransaction(env, {
      account_id: account.id, reference, idempotency_key: `deposit-refund:${deposit.id}:wallet`,
      type: 'security_deposit_refund', direction: 'credit', amount: toNaira(amount), balance_after: refreshed.available_balance,
      narration: `Security deposit refund for ${loan.reference}`, metadata: { deposit_id: deposit.id, loan_id: loan.id, demo: true }, created_at: now,
    })
  }
  const updated: any = await env.DB.prepare("UPDATE security_deposits SET status = 'refunded', refunded_at = ?, refund_reference = ?, updated_at = ? WHERE id = ? RETURNING *")
    .bind(now, reference, now, deposit.id).first()
  await audit(env, request, ctx.user.id, 'deposit.refunded', `Security deposit ${deposit.reference} refunded`, { reference, amount: toNaira(amount) })
  await notifyCustomer(env, loan.customer_id, 'deposit', 'Security deposit refunded', `₦${toNaira(amount)} was returned to your wallet.`, { reference, amount: toNaira(amount), loan: loan.reference })
  return json({
    message: 'Security deposit refunded.',
    data: { deposit: { ...updated, amount_required: toNaira(storedKobo(updated.amount_required)), amount_collected: toNaira(storedKobo(updated.amount_collected)) }, transaction },
  }, 200, request)
}
