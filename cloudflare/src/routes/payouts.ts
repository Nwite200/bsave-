import type { Env } from '../http'
import { json, validationError } from '../http'
import { authenticatedCsrfValid } from '../auth/session'
import { customerBankingContext, verifyPin } from './banking'
import {
  PayoutError, createPayout, nameEnquiry, payoutBanks, payoutConfig, presentPayout, reconcilePayout,
} from '../integrations/payout'

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const value = await request.json()
    return value && typeof value === 'object' ? value as Record<string, any> : {}
  } catch {
    return {}
  }
}

function errorResponse(request: Request, error: unknown): Response {
  if (error instanceof PayoutError) return json({ message: error.message, error: error.code }, error.status, request)
  return json({ message: 'The payout request could not be completed.' }, 502, request)
}

export async function config(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  return json({ data: payoutConfig(env) }, 200, request)
}

export async function banks(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  return json({ data: payoutBanks(env) }, 200, request)
}

export async function enquiry(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!payload.bank_code) return validationError(request, { bank_code: ['Choose a bank.'] })
  if (!/^\d{10}$/.test(String(payload.account_number ?? ''))) return validationError(request, { account_number: ['Enter a valid 10-digit NUBAN account number.'] })
  try {
    return json({ data: nameEnquiry(env, String(payload.bank_code), String(payload.account_number)) }, 200, request)
  } catch (error) {
    return errorResponse(request, error)
  }
}

export async function index(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(50, Math.max(5, Number(url.searchParams.get('per_page') ?? 20)))
  const total: any = await env.DB.prepare('SELECT COUNT(*) AS count FROM payout_requests WHERE customer_id = ?').bind(ctx.customer.id).first()
  const rows = await env.DB.prepare('SELECT * FROM payout_requests WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .bind(ctx.customer.id, perPage, (page - 1) * perPage).all()
  const data = []
  for (const row of rows.results ?? []) data.push(await presentPayout(env, row))
  return json({
    data,
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)), per_page: perPage, total: Number(total?.count ?? 0) },
  }, 200, request)
}

export async function store(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.bank_code) errors.bank_code = ['Choose a bank.']
  if (!payload.bank_name) errors.bank_name = ['The bank name is required.']
  if (!/^\d{10}$/.test(String(payload.account_number ?? ''))) errors.account_number = ['Enter a valid 10-digit NUBAN account number.']
  if (!payload.account_name) errors.account_name = ['The account name is required.']
  if (Object.keys(errors).length) return validationError(request, errors)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })

  try {
    const result = await createPayout(env, request, ctx, payload)
    const payout = await presentPayout(env, result.payout)
    const message = result.payout.status === 'successful'
      ? 'Withdrawal completed.'
      : result.payout.status === 'failed'
        ? 'Withdrawal failed. Funds returned to your wallet.'
        : 'Withdrawal submitted. The bank response is pending.'
    return json({ message, data: payout }, result.created ? 201 : 200, request)
  } catch (error) {
    return errorResponse(request, error)
  }
}

export async function show(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM payout_requests WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Withdrawal not found.' }, 404, request)
  return json({ data: await presentPayout(env, row) }, 200, request)
}

export async function refresh(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  let row: any = await env.DB.prepare('SELECT * FROM payout_requests WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Withdrawal not found.' }, 404, request)
  if (!['successful', 'failed', 'reversed'].includes(row.status)) {
    try {
      row = await reconcilePayout(env, row)
    } catch (error) {
      return errorResponse(request, error)
    }
  }
  return json({
    message: ['successful', 'failed', 'reversed'].includes(row.status) ? 'Status updated.' : 'The bank has not returned a final status yet.',
    data: await presentPayout(env, row),
  }, 200, request)
}
