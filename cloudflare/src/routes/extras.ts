import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid } from '../auth/session'
import { customerBankingContext, recordTransaction, refreshAccount, verifyPin } from './banking'
import { ensureLedgerAccount, ledgerBalance, ledgerPost } from '../banking/ledger'
import { presentAccount, toKobo, toNaira } from '../banking/present'
import billsConfig from '../data/bills.json'
import { notifyCustomer } from '../notifications'

const BILLS_CLEARING = 'platform:bills_clearing'
const VIP_PRINCIPAL = 'platform:vip_principal'
const ELECTRICITY_TARIFF = 6850 // kobo per kWh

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

function parseJson(value: unknown): any {
  if (!value) return null
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return null }
}

function hash(input: string): number {
  let result = 0
  for (let i = 0; i < input.length; i++) result = (result * 31 + input.charCodeAt(i)) >>> 0
  return result
}

function simulatedName(seed: string): string {
  const first = ['ADEBAYO', 'CHIAMAKA', 'IBRAHIM', 'FUNMILAYO', 'EMEKA', 'AISHA', 'TUNDE', 'NGOZI']
  const last = ['OKAFOR', 'BALOGUN', 'YUSUF', 'ADEYEMI', 'NWOSU', 'ALI', 'SANI', 'OKONKWO']
  const value = hash(seed)
  return `${first[value % first.length]} ${last[(value >>> 8) % last.length]}`
}

function simulatedAddress(category: string, seed: string): string {
  const streets = ['Allen Avenue', 'Adeola Odeku Street', 'Herbert Macaulay Way', 'Marina Road', 'Ahmadu Bello Way', 'Ring Road']
  const areas = ['Ikeja', 'Victoria Island', 'Yaba', 'Lekki', 'Wuse II', 'GRA']
  const value = hash(seed)
  return `${(value % 120) + 1} ${streets[(value >>> 5) % streets.length]}, ${areas[(value >>> 9) % areas.length]}, Lagos`
}

function normaliseIdentifier(provider: any, raw: string): string {
  const value = raw.trim()
  if (!value) throw new Error(`Enter the ${provider.identifier_label}.`)
  if (provider.identifier === 'phone') {
    let digits = value.replace(/\D+/g, '')
    if (digits.startsWith('234') && digits.length === 13) digits = `0${digits.slice(3)}`
    if (!/^0[789][01]\d{8}$/.test(digits)) throw new Error('Enter a valid Nigerian mobile number.')
    return digits
  }
  if (provider.identifier === 'meter') {
    const digits = value.replace(/\D+/g, '')
    if (digits.length < 10 || digits.length > 13) throw new Error('Enter a valid meter number (10–13 digits).')
    return digits
  }
  if (provider.identifier === 'smartcard') {
    const digits = value.replace(/\D+/g, '')
    if (digits.length < 10 || digits.length > 12) throw new Error('Enter a valid smartcard number (10–12 digits).')
    return digits
  }
  return value
}

function findProvider(code: string): { provider: any; category: any } {
  for (const category of billsConfig.categories as any[]) {
    for (const provider of category.providers as any[]) {
      if (provider.code === code) return { provider, category }
    }
  }
  throw new Error('Select a supported bill provider.')
}

export async function billCatalog(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  return json({
    data: (billsConfig.categories as any[]).map((category) => ({
      ...category,
      providers: category.providers.map((provider: any) => ({ ...provider, category: category.key, category_name: category.name })),
    })),
    meta: {
      sandbox: true,
      disclosure: 'Sandbox bill payments only. No real biller is credited and no live provider API is called.',
    },
  }, 200, request)
}

export async function validateBill(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  let provider, category, identifier
  try {
    const found = findProvider(String(payload.provider_code ?? ''))
    provider = found.provider
    category = found.category
    identifier = normaliseIdentifier(provider, String(payload.identifier ?? ''))
  } catch (error: any) {
    return validationError(request, { identifier: [error.message] })
  }
  const meterType = (provider.meter_types ?? []).includes(payload.meter_type) ? payload.meter_type : (provider.meter_types ? 'prepaid' : null)
  return json({
    data: {
      provider_code: provider.code,
      provider_name: provider.name,
      category: category.key,
      category_name: category.name,
      identifier,
      identifier_label: provider.identifier_label,
      meter_type: meterType,
      account_name: simulatedName(`${provider.code}|${identifier}`),
      address: simulatedAddress(category.key, `${provider.code}|${identifier}`),
      verified: true,
      sandbox: true,
    },
  }, 200, request)
}

function resolveBillAmount(provider: any, payload: Record<string, any>): { kobo: number; plan: any | null; planName: string | null } {
  if ((provider.amount_type ?? 'open') === 'plan') {
    const plan = (provider.plans ?? []).find((row: any) => row.code === String(payload.plan_code ?? ''))
    if (!plan) throw new Error('Choose a valid plan.')
    return { kobo: toKobo(plan.amount), plan, planName: plan.name }
  }
  if (payload.amount === undefined || payload.amount === null || payload.amount === '') throw new Error('Enter a valid amount.')
  const kobo = toKobo(payload.amount)
  const min = toKobo(provider.min ?? 1)
  const max = toKobo(provider.max ?? 1000000)
  if (kobo < min) throw new Error(`The minimum for this provider is ₦${toNaira(min)}.`)
  if (kobo > max) throw new Error(`The maximum for this provider is ₦${toNaira(max)}.`)
  return { kobo, plan: null, planName: null }
}

function token(): string {
  const groups = []
  for (let i = 0; i < 5; i++) groups.push(String(Math.floor(1000 + Math.random() * 9000)))
  return groups.join('-')
}

function presentBill(payment: any): Record<string, unknown> {
  const metadata = parseJson(payment.metadata) ?? {}
  return {
    id: payment.id,
    reference: payment.reference,
    provider_code: payment.provider_code,
    provider_name: payment.provider_name,
    provider_short: metadata.provider_short ?? null,
    provider_color: metadata.provider_color ?? null,
    category: payment.category,
    identifier: payment.identifier,
    identifier_label: payment.identifier_label,
    meter_type: payment.meter_type,
    plan_code: payment.plan_code,
    plan_name: payment.plan_name,
    amount: decimal(payment.amount),
    fee: decimal(payment.fee),
    status: payment.status,
    token: payment.token,
    units: payment.units,
    address: metadata.address ?? null,
    tariff: metadata.tariff ?? null,
    customer_name: payment.customer_name,
    narration: payment.narration,
    transaction_reference: metadata.transaction_reference ?? null,
    paid_at: payment.paid_at,
    created_at: payment.created_at,
  }
}

export async function payBill(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const existing: any = await env.DB.prepare('SELECT * FROM bill_payments WHERE customer_id = ? AND idempotency_key = ?').bind(ctx.customer.id, idempotency).first()
  if (existing) return json({ message: 'This bill payment was already recorded.', data: { payment: presentBill(existing) } }, 200, request)

  let provider, category, identifier, amount, plan, planName
  try {
    const found = findProvider(String(payload.provider_code ?? ''))
    provider = found.provider
    category = found.category
    identifier = normaliseIdentifier(provider, String(payload.identifier ?? ''))
    const resolved = resolveBillAmount(provider, payload)
    amount = resolved.kobo
    plan = resolved.plan
    planName = resolved.planName
  } catch (error: any) {
    return validationError(request, { billing: [error.message] })
  }

  const meterType = (provider.meter_types ?? []).includes(payload.meter_type) ? payload.meter_type : (provider.meter_types ? 'prepaid' : null)
  if (await ledgerBalance(env, `wallet:${ctx.customer.id}`) < amount) return validationError(request, { amount: ['Insufficient sandbox balance.'] })
  await ensureLedgerAccount(env, BILLS_CLEARING, 'Bill payments clearing', 'liability', 'credit')

  const reference = `BIL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const now = new Date().toISOString()
  const narration = `${provider.name} · ${identifier}${planName ? ` · ${planName}` : ''}`
  try {
    await ledgerPost(env, {
      idempotency_key: `bill:${ctx.customer.id}:${idempotency}`,
      reference,
      type: 'bill_payment',
      description: `Sandbox bill payment ${reference}`,
      lines: [
        { account_id: `wallet:${ctx.customer.id}`, direction: 'debit', amount_kobo: amount, memo: 'Customer wallet' },
        { account_id: BILLS_CLEARING, direction: 'credit', amount_kobo: amount, memo: 'Bill payment clearing' },
      ],
      metadata: { customer_id: ctx.customer.id, provider: provider.code, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger posting failed.'] })
  }
  const account = await refreshAccount(env, ctx.account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference, idempotency_key: `bill:${ctx.customer.id}:${idempotency}:wallet`,
    type: 'bill_payment', direction: 'debit', amount: toNaira(amount), balance_after: account.available_balance,
    narration, counterparty_name: provider.name, metadata: { provider: provider.code, category: category.key, demo: true }, created_at: now,
  })

  const isPrepaidToken = (category.key === 'electricity' && meterType === 'prepaid') || Boolean(provider.token)
  const prepaidToken = isPrepaidToken ? token() : null
  const units = category.key === 'electricity' ? (amount / ELECTRICITY_TARIFF).toFixed(1) : null
  const customerName = simulatedName(`${provider.code}|${identifier}`)
  const address = simulatedAddress(category.key, `${provider.code}|${identifier}`)
  const payment: any = await env.DB.prepare(`
    INSERT INTO bill_payments (customer_id, account_id, sandbox_transaction_id, reference, idempotency_key, provider_code, provider_name,
      category, identifier, identifier_label, meter_type, plan_code, plan_name, amount, fee, status, token, units, customer_name,
      narration, metadata, paid_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', 'completed', ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
  `).bind(
    ctx.customer.id, account.id, transaction.id, reference, idempotency, provider.code, provider.name,
    category.key, identifier, provider.identifier_label, meterType, plan?.code ?? null, planName,
    toNaira(amount), prepaidToken, units, customerName, narration,
    JSON.stringify({
      sandbox: true, transaction_reference: reference, provider_short: provider.short ?? null,
      provider_color: provider.color ?? null, meter_type: meterType, token: prepaidToken, units,
      address, tariff: category.key === 'electricity' ? '68.50' : null,
    }), now, now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'bill.payment', `Sandbox bill payment ${reference}`, { reference, provider: provider.code, amount: toNaira(amount) })
  await notifyCustomer(env, ctx.customer.id, 'bill', 'Bill payment successful', `${provider.name} · ₦${toNaira(amount)} was debited from your sandbox wallet.`, { reference, provider: provider.code, amount: toNaira(amount) })
  return json({
    message: 'Bill payment completed from your sandbox wallet.',
    data: { payment: presentBill(payment), transaction: { id: transaction.id, reference: transaction.reference, balance_after: decimal(transaction.balance_after) } },
  }, 201, request)
}

export async function billHistory(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM bill_payments WHERE customer_id = ? ORDER BY id DESC LIMIT 50').bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentBill) }, 200, request)
}

export async function billShow(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM bill_payments WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'Bill payment not found.' }, 404, request)
  return json({ data: presentBill(row) }, 200, request)
}

// ---------- Virtual cards ----------

function luhn(body: string): string {
  let sum = 0
  let double = true
  for (let i = body.length - 1; i >= 0; i--) {
    let digit = Number(body[i])
    if (double) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    double = !double
  }
  return String((10 - (sum % 10)) % 10)
}

function generatePan(brand: string): string {
  let body = brand === 'mastercard' ? '5555' : '4242'
  while (body.length < 15) body += String(Math.floor(Math.random() * 10))
  return body + luhn(body)
}

function presentCard(card: any): Record<string, unknown> {
  return {
    id: card.id,
    reference: card.reference,
    name_on_card: card.name_on_card,
    brand: card.brand,
    brand_label: card.brand === 'mastercard' ? 'Mastercard' : 'Visa',
    design: card.design,
    last4: card.last4,
    masked_number: `•••• •••• •••• ${card.last4}`,
    expiry: `${card.expiry_month}/${String(card.expiry_year).slice(-2)}`,
    status: card.status,
    spend_limit: decimal(card.spend_limit),
    currency: card.currency,
    created_at: card.created_at,
  }
}

export async function cardsIndex(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM virtual_cards WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  return json({ data: (rows.results ?? []).map(presentCard), meta: { sandbox: true, max_active: 3 } }, 200, request)
}

export async function createCard(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const active: any = await env.DB.prepare("SELECT COUNT(*) AS count FROM virtual_cards WHERE customer_id = ? AND status IN ('active','frozen')").bind(ctx.customer.id).first()
  if (Number(active?.count ?? 0) >= 3) return validationError(request, { card: ['You can hold up to 3 active virtual cards. Terminate one first.'] })
  const brand = ['visa', 'mastercard'].includes(payload.brand) ? payload.brand : 'visa'
  const design = ['emerald', 'gold', 'ink'].includes(payload.design) ? payload.design : 'emerald'
  const limit = payload.spend_limit === undefined ? 200000 : toKobo(payload.spend_limit)
  if (limit < 100000 || limit > 100000000) return validationError(request, { spend_limit: ['Set a card limit between ₦1,000 and ₦1,000,000.'] })
  const name = String(payload.name_on_card ?? `${ctx.customer.first_name} ${ctx.customer.last_name}`).trim().toUpperCase().slice(0, 26) || 'BUDGET S CUSTOMER'
  const pan = generatePan(brand)
  const expiry = new Date(); expiry.setUTCFullYear(expiry.getUTCFullYear() + 3)
  const now = new Date().toISOString()
  const reference = `VCD-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const card: any = await env.DB.prepare(`
    INSERT INTO virtual_cards (customer_id, account_id, reference, name_on_card, brand, design, pan, last4, expiry_month,
      expiry_year, cvv, status, spend_limit, currency, metadata, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 'NGN', ?, ?, ?) RETURNING *
  `).bind(
    ctx.customer.id, ctx.account.id, reference, name, brand, design, pan, pan.slice(-4),
    String(expiry.getUTCMonth() + 1).padStart(2, '0'), String(expiry.getUTCFullYear()),
    String(Math.floor(Math.random() * 1000)).padStart(3, '0'), toNaira(limit),
    JSON.stringify({ sandbox: true, design, disclosure: 'Sandbox virtual card. It is not issued by a card network and cannot be used for real purchases.' }),
    now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'card.created', `Sandbox virtual card ${reference} created`, { reference })
  return json({ message: 'Virtual card created.', data: presentCard(card) }, 201, request)
}

export async function cardDetails(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  const card: any = await env.DB.prepare('SELECT * FROM virtual_cards WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!card) return json({ message: 'Card not found.' }, 404, request)
  if (card.status === 'terminated') return validationError(request, { card: ['This card has been terminated.'] })
  return json({
    data: {
      id: card.id, reference: card.reference, name_on_card: card.name_on_card,
      number: String(card.pan).replace(/(.{4})/g, '$1 ').trim(), cvv: card.cvv,
      expiry: `${card.expiry_month}/${String(card.expiry_year).slice(-2)}`,
      brand: card.brand, brand_label: card.brand === 'mastercard' ? 'Mastercard' : 'Visa',
      status: card.status, spend_limit: decimal(card.spend_limit), currency: card.currency, sandbox: true,
    },
  }, 200, request)
}

export async function updateCard(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const card: any = await env.DB.prepare('SELECT * FROM virtual_cards WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!card) return json({ message: 'Card not found.' }, 404, request)
  if (card.status === 'terminated') return validationError(request, { card: ['This card has been terminated.'] })
  const now = new Date().toISOString()
  if (payload.status !== undefined) {
    if (!['active', 'frozen'].includes(payload.status)) return validationError(request, { status: ['Choose active or frozen.'] })
    await env.DB.prepare('UPDATE virtual_cards SET status = ?, frozen_at = ?, updated_at = ? WHERE id = ?')
      .bind(payload.status, payload.status === 'frozen' ? now : null, now, card.id).run()
  }
  if (payload.spend_limit !== undefined) {
    const limit = toKobo(payload.spend_limit)
    if (limit < 100000 || limit > 100000000) return validationError(request, { spend_limit: ['Set a card limit between ₦1,000 and ₦1,000,000.'] })
    await env.DB.prepare('UPDATE virtual_cards SET spend_limit = ?, updated_at = ? WHERE id = ?').bind(toNaira(limit), now, card.id).run()
  }
  const updated: any = await env.DB.prepare('SELECT * FROM virtual_cards WHERE id = ?').bind(card.id).first()
  await audit(env, request, ctx.user.id, 'card.updated', `Sandbox virtual card ${card.reference} updated`, { reference: card.reference })
  return json({ message: 'Virtual card updated.', data: presentCard(updated) }, 200, request)
}

export async function destroyCard(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  const card: any = await env.DB.prepare('SELECT * FROM virtual_cards WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!card) return json({ message: 'Card not found.' }, 404, request)
  const now = new Date().toISOString()
  const updated: any = await env.DB.prepare("UPDATE virtual_cards SET status = 'terminated', terminated_at = ?, updated_at = ? WHERE id = ? RETURNING *")
    .bind(now, now, card.id).first()
  await audit(env, request, ctx.user.id, 'card.terminated', `Sandbox virtual card ${card.reference} terminated`, { reference: card.reference })
  return json({ message: 'Virtual card terminated.', data: presentCard(updated) }, 200, request)
}

// ---------- VIP investments ----------

const VIP_TERMS = {
  label: 'VIP Investment',
  currency: 'NGN',
  monthly_rate: 0.025,
  monthly_rate_percent: 2.5,
  tenor_months: 12,
  min_amount: '50000.00',
  max_amount: '5000000.00',
  requires_verified_kyc: true,
  enabled: true,
}

function presentVip(investment: any, payouts: any[] = []): Record<string, unknown> {
  return {
    ...investment,
    principal: decimal(investment.principal),
    monthly_payout: decimal(investment.monthly_payout),
    total_return: decimal(investment.total_return),
    total_paid: decimal(investment.total_paid),
    payouts: payouts.map((row) => ({ ...row, amount: decimal(row.amount) })),
  }
}

export async function vipIndex(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM vip_investments WHERE customer_id = ? ORDER BY id DESC LIMIT 50').bind(ctx.customer.id).all()
  const summary: any = await env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS active_plans,
      COALESCE(SUM(CASE WHEN status = 'active' THEN principal ELSE 0 END), 0) AS active_principal,
      COALESCE(SUM(CASE WHEN status = 'active' THEN monthly_payout ELSE 0 END), 0) AS monthly_income,
      COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_plans
    FROM vip_investments WHERE customer_id = ?`).bind(ctx.customer.id).first()
  const earned: any = await env.DB.prepare("SELECT COALESCE(SUM(p.amount), 0) AS total FROM vip_investment_payouts p JOIN vip_investments v ON v.id = p.vip_investment_id WHERE v.customer_id = ? AND p.kind = 'monthly'").bind(ctx.customer.id).first()
  return json({
    terms: VIP_TERMS,
    summary: {
      active_plans: Number(summary?.active_plans ?? 0),
      active_principal: decimal(summary?.active_principal),
      monthly_income: decimal(summary?.monthly_income),
      total_earned: decimal(earned?.total),
      completed_plans: Number(summary?.completed_plans ?? 0),
    },
    data: (rows.results ?? []).map((row: any) => presentVip(row)),
  }, 200, request)
}

export async function createVip(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  let amount: number
  try { amount = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  if (amount < 5000000) return validationError(request, { amount: ['The minimum VIP Investment is ₦50,000.00.'] })
  if (amount > 500000000) return validationError(request, { amount: ['The maximum VIP Investment is ₦5,000,000.00.'] })
  if (ctx.customer.kyc_status !== 'verified') return validationError(request, { amount: ['Complete identity verification before starting a VIP Investment.'] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const existing: any = await env.DB.prepare('SELECT * FROM vip_investments WHERE idempotency_key = ?').bind(idempotency).first()
  if (existing) return json({ message: 'This VIP Investment was already recorded.', data: presentVip(existing) }, 200, request)
  if (await ledgerBalance(env, `wallet:${ctx.customer.id}`) < amount) return validationError(request, { amount: ['Insufficient sandbox balance. Add test funds before investing.'] })

  await ensureLedgerAccount(env, VIP_PRINCIPAL, 'VIP Investment principal held', 'liability', 'credit')
  const reference = `VIP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const now = new Date().toISOString()
  try {
    await ledgerPost(env, {
      idempotency_key: `vip:${idempotency}`,
      reference,
      type: 'vip_investment',
      description: `VIP Investment principal · ${reference}`,
      lines: [
        { account_id: `wallet:${ctx.customer.id}`, direction: 'debit', amount_kobo: amount, memo: 'Customer wallet' },
        { account_id: VIP_PRINCIPAL, direction: 'credit', amount_kobo: amount, memo: 'VIP Investment principal held' },
      ],
      metadata: { customer_id: ctx.customer.id, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger posting failed.'] })
  }
  const account = await refreshAccount(env, ctx.account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference, idempotency_key: `vip:${idempotency}:wallet`, type: 'vip_investment',
    direction: 'debit', amount: toNaira(amount), balance_after: account.available_balance,
    narration: `VIP Investment · ${reference}`, metadata: { reference, demo: true }, created_at: now,
  })
  const monthly = Number((BigInt(amount) * 25n + 500n) / 1000n) // 2.5% of principal, rounded to kobo
  const totalReturn = monthly * 12
  const maturity = new Date(now); maturity.setUTCMonth(maturity.getUTCMonth() + 12)
  const next = new Date(now); next.setUTCMonth(next.getUTCMonth() + 1)
  const investment: any = await env.DB.prepare(`
    INSERT INTO vip_investments (reference, idempotency_key, customer_id, sandbox_account_id, sandbox_transaction_id, principal,
      monthly_rate, tenor_months, monthly_payout, total_return, total_paid, payouts_made, status, started_at, maturity_at,
      next_payout_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, '0.025', 12, ?, ?, '0.00', 0, 'active', ?, ?, ?, ?, ?) RETURNING *
  `).bind(
    reference, idempotency, ctx.customer.id, account.id, transaction.id, toNaira(amount),
    toNaira(monthly), toNaira(totalReturn), now, maturity.toISOString(), next.toISOString(), now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'vip_investment.started', `VIP Investment ${reference} started`, { reference, amount: toNaira(amount) })
  return json({ message: 'VIP Investment started.', data: presentVip(investment), summary: { active_plans: 1, active_principal: toNaira(amount), monthly_income: toNaira(monthly) }, terms: VIP_TERMS }, 201, request)
}

export async function showVip(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const row: any = await env.DB.prepare('SELECT * FROM vip_investments WHERE id = ? AND customer_id = ?').bind(Number(id), ctx.customer.id).first()
  if (!row) return json({ message: 'VIP Investment not found.' }, 404, request)
  const payouts = await env.DB.prepare('SELECT * FROM vip_investment_payouts WHERE vip_investment_id = ? ORDER BY sequence').bind(row.id).all()
  return json({ data: presentVip(row, payouts.results ?? []) }, 200, request)
}

// ---------- Ajo groups ----------

function presentAjo(group: any, members: any[]): Record<string, unknown> {
  return {
    id: group.id,
    reference: group.reference,
    name: group.name,
    contribution_amount: decimal(group.contribution_amount),
    frequency: group.frequency,
    member_limit: group.member_limit,
    start_date: group.start_date,
    status: group.status,
    rejection_reason: group.rejection_reason,
    schedule: parseJson(group.schedule) ?? [],
    members: members.map((member) => ({
      id: member.id, name: member.name, phone: member.phone, position: member.position,
      is_creator: Boolean(member.is_creator), status: member.status,
    })),
    created_at: group.created_at,
  }
}

export async function ajoIndex(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const groups = await env.DB.prepare('SELECT * FROM ajo_groups WHERE creator_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  const data = []
  for (const group of groups.results ?? []) {
    const members = await env.DB.prepare('SELECT * FROM ajo_members WHERE group_id = ? ORDER BY position').bind((group as any).id).all()
    data.push(presentAjo(group, members.results ?? []))
  }
  return json({ data }, 200, request)
}

export async function createAjo(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  const limit = Number(payload.member_limit)
  if (![5, 10, 20, 30].includes(limit)) errors.member_limit = ['Choose a group size of 5, 10, 20 or 30.']
  if (!['weekly', 'monthly'].includes(payload.frequency)) errors.frequency = ['Choose weekly or monthly.']
  let amount = 0
  try { amount = toKobo(payload.contribution_amount) } catch (error: any) { errors.contribution_amount = [error.message] }
  if (amount && (amount < 100000 || amount > 100000000)) errors.contribution_amount = ['Contribution must be between ₦1,000 and ₦1,000,000.']
  if (!payload.start_date || Number.isNaN(Date.parse(payload.start_date))) errors.start_date = ['Choose a start date.']
  else if (String(payload.start_date).slice(0, 10) < new Date().toISOString().slice(0, 10)) errors.start_date = ['Start date cannot be in the past.']
  const incoming = Array.isArray(payload.members) ? payload.members : []
  if (incoming.length < 1 || incoming.length > limit - 1) errors.members = [`Add between 1 and ${limit - 1} members.`]
  if (Object.keys(errors).length) return validationError(request, errors)

  const creatorPhone = String(ctx.customer.phone ?? '').replace(/\D+/g, '')
  const members = incoming
    .map((member: any) => ({
      name: String(member.name ?? '').trim(),
      phone: String(member.phone ?? '').replace(/\D+/g, ''),
      email: member.email ?? null,
    }))
    .filter((member: any) => member.name && member.phone)
  const seen = new Set<string>()
  for (const member of members) {
    if (seen.has(member.phone)) return validationError(request, { members: ['Member phone numbers must be unique.'] })
    seen.add(member.phone)
  }
  const filtered = members.filter((member: any) => member.phone !== creatorPhone)
  filtered.unshift({ name: `${ctx.customer.first_name} ${ctx.customer.last_name}`.replace(/\s+/g, ' ').trim(), phone: creatorPhone, email: ctx.customer.email })
  if (filtered.length > limit) return validationError(request, { members: [`This group only has ${limit} slots, including you.`] })

  const now = new Date().toISOString()
  const reference = `AJO-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`
  const group: any = await env.DB.prepare(`
    INSERT INTO ajo_groups (reference, creator_id, name, contribution_amount, frequency, member_limit, start_date, status, payout_order, metadata, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?, ?, ?) RETURNING *
  `).bind(
    reference, ctx.customer.id, String(payload.name).trim().slice(0, 80), toNaira(amount), payload.frequency, limit,
    String(payload.start_date).slice(0, 10), JSON.stringify(filtered.map((_, index) => index)),
    JSON.stringify({ sandbox: true, members_target: limit }), now, now,
  ).first()
  for (const [index, member] of filtered.entries()) {
    await env.DB.prepare(`
      INSERT INTO ajo_members (group_id, name, phone, email, position, is_creator, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).bind(group.id, member.name.toUpperCase(), member.phone, member.email, index, index === 0 ? 1 : 0, now, now).run()
  }
  await audit(env, request, ctx.user.id, 'ajo.created', `Ajo group ${reference} submitted`, { reference })
  const saved = await env.DB.prepare('SELECT * FROM ajo_members WHERE group_id = ? ORDER BY position').bind(group.id).all()
  return json({ message: 'Ajo group submitted for admin approval.', data: presentAjo(group, saved.results ?? []) }, 201, request)
}

// ---------- Daily savings (read-only customer summary) ----------

export async function dailySavings(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const now = new Date().toISOString()
  let account: any = await env.DB.prepare('SELECT * FROM daily_savings_accounts WHERE customer_id = ?').bind(ctx.customer.id).first()
  if (!account) {
    const start = now.slice(0, 10)
    const next = new Date(now); next.setUTCDate(next.getUTCDate() + 30)
    account = await env.DB.prepare(`
      INSERT INTO daily_savings_accounts (customer_id, account_number, balance, daily_target, status, start_date, cycle_days,
        monthly_deduction, next_settlement_date, created_at, updated_at)
      VALUES (?, ?, '0.00', '1000.00', 'active', ?, 30, '1000.00', ?, ?, ?) RETURNING *
    `).bind(ctx.customer.id, `DSA${String(ctx.customer.id).padStart(8, '0')}`, start, next.toISOString().slice(0, 10), now, now).first()
  }
  const transactions = await env.DB.prepare('SELECT * FROM daily_savings_transactions WHERE account_id = ? ORDER BY id DESC LIMIT 30').bind(account.id).all()
  const rows = transactions.results ?? []
  const collected = rows.reduce((sum: number, row: any) => sum + toKobo(row.amount), 0)
  const today = rows.filter((row: any) => String(row.collection_date).slice(0, 10) === now.slice(0, 10)).reduce((sum: number, row: any) => sum + toKobo(row.amount), 0)
  const start = new Date(`${account.start_date}T00:00:00.000Z`)
  const elapsed = Math.min(Number(account.cycle_days ?? 30), Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000) + 1))
  const expected = toKobo(account.daily_target) * elapsed
  const payout = Math.max(0, collected - toKobo(account.monthly_deduction))
  return json({
    data: {
      account: {
        id: account.id, account_number: account.account_number, balance: decimal(account.balance),
        daily_target: decimal(account.daily_target), status: account.status, start_date: account.start_date,
        cycle_days: account.cycle_days, monthly_deduction: decimal(account.monthly_deduction),
        next_settlement_date: account.next_settlement_date,
      },
      today_total: toNaira(today),
      collected_total: toNaira(collected),
      successful_days: new Set(rows.map((row: any) => row.collection_date).filter(Boolean)).size,
      missed_days: Math.max(0, elapsed - new Set(rows.map((row: any) => row.collection_date).filter(Boolean)).size),
      expected_to_date: toNaira(expected),
      outstanding: toNaira(Math.max(0, expected - collected)),
      expected_payout: toNaira(payout),
      history: rows.map((row: any) => ({
        id: row.id, reference: row.reference, receipt_number: row.receipt_number, collection_date: row.collection_date,
        amount: decimal(row.amount), type: row.type, balance_after: decimal(row.balance_after), narration: row.narration,
        status: row.status, created_at: row.created_at,
      })),
    },
  }, 200, request)
}
