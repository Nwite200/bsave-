import type { Env } from '../http'
import { json, validationError } from '../http'
import { authenticatedCsrfValid, findSession } from '../auth/session'
import { customerForUser, isCustomerUser, loadUser } from '../auth/users'
import { customerBankingContext } from './banking'
import { presentApplication, presentLoan, presentPayment, presentSchedule, toKobo, toNaira } from '../banking/present'
import { notifyCustomer } from '../notifications'
import { quoteLoan, ratesFromProduct } from '../loans/calculator'

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const value = await request.json()
    return value && typeof value === 'object' ? value as Record<string, any> : {}
  } catch {
    return {}
  }
}

async function productFor(env: Env, id: unknown): Promise<any | null> {
  if (!id) return null
  return env.DB.prepare('SELECT * FROM loan_products WHERE id = ? AND is_active = 1').bind(Number(id)).first()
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

async function quoteFor(env: Env, principalKobo: number, months: number, productId?: unknown, firstDueDate?: string) {
  const product = await productFor(env, productId)
  if (productId && !product) throw new Error('Loan product not found.')
  if (product) {
    if (principalKobo < Number(product.min_amount) * 100) throw new Error('Amount is below this product minimum.')
    if (principalKobo > Number(product.max_amount) * 100) throw new Error('Amount exceeds this product maximum.')
    if (months < Number(product.min_duration_months) || months > Number(product.max_duration_months)) throw new Error('Duration is outside the product range.')
  }
  const rates = ratesFromProduct(product)
  rates.deposit_withheld_from_principal = await depositWithheld(env)
  return { product, quote: quoteLoan(principalKobo, months, rates, firstDueDate) }
}

export async function publicQuote(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url)
  let principalKobo: number
  try { principalKobo = toKobo(url.searchParams.get('principal')) } catch (error: any) { return validationError(request, { principal: [error.message] }) }
  const months = Number(url.searchParams.get('duration_months'))
  if (!Number.isInteger(months) || months < 1 || months > 60) return validationError(request, { duration_months: ['Duration must be between 1 and 60 months.'] })
  try {
    const result = await quoteFor(env, principalKobo, months, url.searchParams.get('loan_product_id') ?? undefined, url.searchParams.get('first_due_date') ?? undefined)
    return json({ data: result.quote }, 200, request)
  } catch (error: any) {
    return validationError(request, { principal: [error.message] })
  }
}

export async function applications(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM loan_applications WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentApplication) }, 200, request)
}

export async function storeApplication(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  let principalKobo: number
  try { principalKobo = toKobo(payload.principal) } catch (error: any) { return validationError(request, { principal: [error.message] }) }
  const months = Number(payload.duration_months)
  if (!Number.isInteger(months) || months < 1 || months > 60) return validationError(request, { duration_months: ['Duration must be between 1 and 60 months.'] })

  let result
  try {
    result = await quoteFor(env, principalKobo, months, payload.loan_product_id, payload.requested_first_due_date)
  } catch (error: any) {
    return validationError(request, { principal: [error.message] })
  }
  if (!result.product) return validationError(request, { loan_product_id: ['Choose a loan product.'] })

  const status = ctx.customer.kyc_status === 'verified' ? 'submitted' : 'pending_kyc'
  const now = new Date().toISOString()
  const reference = `APP-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const quote = result.quote
  const application = await env.DB.prepare(`
    INSERT INTO loan_applications
      (reference, customer_id, loan_product_id, product_name, category, principal, duration_months, purpose, status, pricing_snapshot, interest_amount, insurance_amount, annual_charge_amount, total_repayment, security_deposit_amount, monthly_instalment, net_disbursement, requested_first_due_date, submitted_at, metadata, created_at, updated_at, is_test)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    RETURNING *
  `).bind(
    reference, ctx.customer.id, result.product.id, result.product.name, result.product.category,
    quote.principal, months, payload.purpose ?? null, status, JSON.stringify(quote.pricing_snapshot),
    quote.interest_amount, quote.insurance_amount, quote.annual_charge_amount, quote.total_repayment,
    quote.security_deposit_amount, quote.monthly_instalment, quote.net_disbursement,
    payload.requested_first_due_date ?? null, now, JSON.stringify({ quote, environment: 'staging' }), now, now,
  ).first()

  await notifyCustomer(env, ctx.customer.id, 'loan', 'Application received', `Application ${reference} was received${status === 'pending_kyc' ? ' and is waiting for KYC verification' : ''}.`, { application_id: application.id, reference })
  return json({ message: 'Application submitted.', data: presentApplication(application) }, 201, request)
}

export async function application(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row = await env.DB.prepare('SELECT * FROM loan_applications WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Application not found.' }, 404, request)
  return json({ data: presentApplication(row) }, 200, request)
}

export async function acceptApplication(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const application: any = await env.DB.prepare('SELECT * FROM loan_applications WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!application) return json({ message: 'Application not found.' }, 404, request)
  if (application.status !== 'awaiting_acceptance') return validationError(request, { status: ['This application is not awaiting acceptance.'] })

  const metadata = application.metadata ? JSON.parse(application.metadata) : {}
  const quote = metadata.quote
  if (!quote?.schedule) return validationError(request, { status: ['The accepted quote is unavailable.'] })
  const now = new Date().toISOString()
  const loanReference = `LN-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const firstDue = quote.schedule[0]?.due_date ?? now.slice(0, 10)
  const maturity = quote.schedule[quote.schedule.length - 1]?.due_date ?? firstDue
  const approval: any = await env.DB.prepare(
    "SELECT approver_id FROM loan_approvals WHERE loan_application_id = ? AND decision = 'approved' ORDER BY id DESC",
  ).bind(application.id).first()
  const loan = await env.DB.prepare(`
    INSERT INTO loans
      (reference, loan_application_id, customer_id, loan_product_id, principal, pricing_snapshot, interest_amount, insurance_amount, annual_charge_amount, total_repayment, security_deposit_amount, monthly_instalment, amount_disbursed, total_paid, outstanding_balance, status, first_due_date, maturity_date, approved_by, created_at, updated_at, is_test, environment)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'awaiting_disbursement', ?, ?, ?, ?, ?, 1, 'staging')
    RETURNING *
  `).bind(
    loanReference, application.id, ctx.customer.id, application.loan_product_id, application.principal,
    application.pricing_snapshot, application.interest_amount, application.insurance_amount,
    application.annual_charge_amount, application.total_repayment, application.security_deposit_amount,
    application.monthly_instalment, application.total_repayment, firstDue, maturity, approval?.approver_id ?? null, now, now,
  ).first() as any

  for (const row of quote.schedule) {
    await env.DB.prepare(`
      INSERT INTO loan_schedules (loan_id, installment_no, due_date, principal_due, interest_due, insurance_due, annual_charge_due, total_due, amount_paid, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, ?)
    `).bind(
      loan.id, row.installment_no, row.due_date, row.principal_due, row.interest_due,
      row.insurance_due, row.annual_charge_due, row.total_due, now, now,
    ).run()
  }

  await env.DB.prepare("UPDATE loan_applications SET status = 'awaiting_disbursement', agreement_reference = ?, agreement_accepted_at = ?, updated_at = ? WHERE id = ?")
    .bind(`AGR-${application.reference}`, now, now, application.id).run()

  await notifyCustomer(env, ctx.customer.id, 'loan', 'Agreement accepted', `Loan ${loanReference} is awaiting disbursement.`, { loan_id: loan.id, reference: loanReference })
  return json({ message: 'Agreement accepted. The loan is awaiting disbursement.', data: presentLoan(loan) }, 200, request)
}

export async function cancelApplication(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const application: any = await env.DB.prepare('SELECT * FROM loan_applications WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!application) return json({ message: 'Application not found.' }, 404, request)
  if (!['draft', 'submitted', 'pending_kyc', 'under_review', 'info_required', 'awaiting_acceptance'].includes(application.status)) {
    return validationError(request, { status: ['This application can no longer be cancelled.'] })
  }
  const now = new Date().toISOString()
  const updated = await env.DB.prepare("UPDATE loan_applications SET status = 'cancelled', updated_at = ? WHERE id = ? RETURNING *")
    .bind(now, application.id).first()
  return json({ message: 'Application cancelled.', data: presentApplication(updated) }, 200, request)
}

export async function payments(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM payment_records WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentPayment) }, 200, request)
}

export async function receipt(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const payment: any = await env.DB.prepare('SELECT * FROM payment_records WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!payment) return json({ message: 'Payment not found.' }, 404, request)
  const loan: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ?').bind(payment.loan_id).first()
  return json({
    data: {
      payment: presentPayment(payment),
      loan: loan ? { id: loan.id, reference: loan.reference, status: loan.status, outstanding_balance: toNaira(storedKobo(loan.outstanding_balance)) } : null,
      receipt_number: payment.receipt_number,
      issued_at: payment.confirmed_at,
      sandbox: true,
    },
  }, 200, request)
}

export async function loans(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM loans WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentLoan) }, 200, request)
}

export async function loan(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Loan not found.' }, 404, request)
  const schedules = await env.DB.prepare('SELECT * FROM loan_schedules WHERE loan_id = ? ORDER BY installment_no').bind(row.id).all()
  return json({ data: { ...presentLoan(row), schedules: (schedules.results ?? []).map(presentSchedule) } }, 200, request)
}

function storedKobo(value: unknown): number {
  const raw = String(value ?? '0')
  if (!/^\d+(\.\d+)?$/.test(raw)) return 0
  const [whole, fraction = ''] = raw.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2))
}

export async function settlement(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM loans WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Loan not found.' }, 404, request)
  const schedules = await env.DB.prepare("SELECT * FROM loan_schedules WHERE loan_id = ? AND status IN ('pending','partial')").bind(row.id).all()
  let principal = 0
  let interest = 0
  let insurance = 0
  let annual = 0
  for (const schedule of schedules.results ?? []) {
    principal += storedKobo(schedule.principal_due)
    interest += storedKobo(schedule.interest_due)
    insurance += storedKobo(schedule.insurance_due)
    annual += storedKobo(schedule.annual_charge_due)
  }
  const total = principal + interest + insurance + annual
  return json({
    data: {
      principal_outstanding: toNaira(principal),
      interest_adjustment: toNaira(interest),
      insurance_adjustment: toNaira(insurance),
      annual_charge_adjustment: toNaira(annual),
      settlement_amount: toNaira(total),
      rebate_rate: 1,
    },
  }, 200, request)
}

