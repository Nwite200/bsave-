import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid, findSession } from '../auth/session'
import { hashPassword, verifyPassword } from '../auth/password'
import { notifyCustomer } from '../notifications'
import { customerForUser, isCustomerUser, loadUser } from '../auth/users'
import { LedgerError, ensureLedgerAccount, ledgerBalance, ledgerPost, ledgerTransfer } from '../banking/ledger'
import { presentAccount, presentTransaction, reference, toKobo, toNaira } from '../banking/present'

const CASH = 'platform:cash'
const MAX_DEPOSIT = 1_000_000
const MAX_WITHDRAWAL = 1_000_000
const MAX_TRANSFER = 1_000_000
const MAX_BALANCE = 5_000_000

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

export async function customerBankingContext(env: Env, request: Request): Promise<{ session: any; user: any; customer: any; account: any } | Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isCustomerUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  const customer = await customerForUser(env, session.user_id)
  if (!customer) return json({ message: 'Customer profile not found.' }, 404, request)
  const account = await ensureAccount(env, customer)
  return { session, user, customer, account }
}

export async function ensureAccount(env: Env, customer: any): Promise<any> {
  let account = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(customer.id).first()
  const now = new Date().toISOString()
  if (!account) {
    const name = [customer.first_name, customer.middle_name, customer.last_name].filter(Boolean).join(' ')
    try {
      await env.DB.prepare(`
        INSERT INTO sandbox_accounts (customer_id, reference, account_number, account_name, currency, ledger_balance, available_balance, status, is_sandbox, tier, per_transaction_limit, daily_out_limit, monthly_out_limit, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'NGN', 0, 0, 'active', 1, 'sandbox', 1000000, 2000000, 5000000, ?, ?)
      `).bind(customer.id, `SBA-${crypto.randomUUID().slice(0, 10).toUpperCase()}`, `SBX${String(customer.id).padStart(8, '0')}`, name, now, now).run()
    } catch {
      // A concurrent request may have created it.
    }
    account = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE customer_id = ?').bind(customer.id).first()
  }
  await ensureLedgerAccount(env, `wallet:${customer.id}`, `Wallet ${customer.id}`, 'liability', 'credit', 'customer', String(customer.id))
  return account
}

export async function refreshAccount(env: Env, account: any): Promise<any> {
  const kobo = await ledgerBalance(env, `wallet:${account.customer_id}`)
  const balance = toNaira(kobo)
  await env.DB.prepare('UPDATE sandbox_accounts SET ledger_balance = ?, available_balance = ?, updated_at = ? WHERE id = ?')
    .bind(balance, balance, new Date().toISOString(), account.id).run()
  return env.DB.prepare('SELECT * FROM sandbox_accounts WHERE id = ?').bind(account.id).first()
}

async function ensureCash(env: Env): Promise<void> {
  await ensureLedgerAccount(env, CASH, 'Sandbox cash settlement', 'asset', 'debit')
}

function storedKobo(value: unknown): number {
  const raw = String(value ?? '0')
  if (!/^\d+(\.\d+)?$/.test(raw)) return 0
  const [whole, fraction = ''] = raw.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2))
}

export async function verifyPin(env: Env, user: any, pin: unknown): Promise<boolean> {
  if (!user.transaction_pin_hash) return false
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return false
  return verifyPassword(env, pin, String(user.transaction_pin_hash))
}

export async function recordTransaction(env: Env, data: Record<string, any>): Promise<any> {
  await env.DB.prepare(`
    INSERT OR IGNORE INTO sandbox_transactions
      (account_id, reference, idempotency_key, type, direction, amount, fee, balance_after, status, counterparty_account_id, counterparty_name, counterparty_account_number, narration, metadata, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    data.account_id, data.reference, data.idempotency_key, data.type, data.direction,
    data.amount, data.fee ?? '0.00', data.balance_after, data.status ?? 'completed',
    data.counterparty_account_id ?? null, data.counterparty_name ?? null,
    data.counterparty_account_number ?? null, data.narration ?? null,
    data.metadata ? JSON.stringify(data.metadata) : null, data.created_at, data.created_at,
  ).run()
  return env.DB.prepare('SELECT * FROM sandbox_transactions WHERE idempotency_key = ?').bind(data.idempotency_key).first()
}

export async function dashboard(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const account = await refreshAccount(env, ctx.account)
  const recent = await env.DB.prepare('SELECT * FROM sandbox_transactions WHERE account_id = ? ORDER BY created_at DESC, id DESC LIMIT 8').bind(account.id).all()
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0)
  const month: any = await env.DB.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS money_in,
      COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS money_out
    FROM sandbox_transactions WHERE account_id = ? AND created_at >= ?
  `).bind(account.id, start.toISOString()).first()
  const beneficiaries = await env.DB.prepare('SELECT * FROM sandbox_beneficiaries WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()

  return json({
    data: {
      mode: 'sandbox',
      label: 'Sandbox banking',
      account: presentAccount(account),
      month: { money_in: toNaira(storedKobo(month?.money_in)), money_out: toNaira(storedKobo(month?.money_out)) },
      recent: (recent.results ?? []).map(presentTransaction),
      recent_activities: [],
      goals: [],
      loans: [],
      beneficiaries: beneficiaries.results ?? [],
      savings_funded: '0.00',
    },
  }, 200, request)
}

export async function transactions(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(50, Math.max(5, Number(url.searchParams.get('per_page') ?? 20)))
  const direction = url.searchParams.get('direction')
  const type = url.searchParams.get('type')
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  const search = url.searchParams.get('search')

  const where = ['account_id = ?']
  const bindings: any[] = [ctx.account.id]
  if (direction === 'credit' || direction === 'debit') { where.push('direction = ?'); bindings.push(direction) }
  if (type) { where.push('type = ?'); bindings.push(type) }
  if (from) { where.push('created_at >= ?'); bindings.push(`${from}T00:00:00.000Z`) }
  if (to) { where.push('created_at <= ?'); bindings.push(`${to}T23:59:59.999Z`) }
  if (search) {
    where.push('(narration LIKE ? OR counterparty_name LIKE ? OR counterparty_account_number LIKE ? OR reference LIKE ? OR type LIKE ?)')
    const term = `%${search}%`
    bindings.push(term, term, term, term, term)
  }
  const clause = where.join(' AND ')
  const totals: any = await env.DB.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END), 0) AS money_in,
      COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END), 0) AS money_out,
      COUNT(*) AS count
    FROM sandbox_transactions WHERE ${clause}
  `).bind(...bindings).first()
  const count = Number(totals?.count ?? 0)
  const rows = await env.DB.prepare(`SELECT * FROM sandbox_transactions WHERE ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .bind(...bindings, perPage, (page - 1) * perPage).all()

  return json({
    data: (rows.results ?? []).map(presentTransaction),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(count / perPage)), per_page: perPage, total: count, count },
    totals: {
      money_in: toNaira(storedKobo(totals?.money_in)),
      money_out: toNaira(storedKobo(totals?.money_out)),
      net: toNaira(storedKobo(totals?.money_in) - storedKobo(totals?.money_out)),
    },
  }, 200, request)
}

export async function deposit(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  let kobo: number
  try { kobo = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  if (kobo > MAX_DEPOSIT * 100) return validationError(request, { amount: [`The maximum sandbox deposit is ₦${MAX_DEPOSIT.toLocaleString()}.`] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const existing = await env.DB.prepare('SELECT * FROM sandbox_transactions WHERE idempotency_key = ?').bind(`deposit:${idempotency}`).first()
  if (existing) return json({ message: 'This sandbox funding was already recorded.', data: { transaction: presentTransaction(existing), account: presentAccount(ctx.account) } }, 200, request)

  await ensureCash(env)
  const current = await ledgerBalance(env, `wallet:${ctx.customer.id}`)
  if (current + kobo > MAX_BALANCE * 100) return validationError(request, { amount: ['This sandbox account has reached its test funding limit.'] })
  const referenceValue = reference()
  try {
    await ledgerPost(env, {
      idempotency_key: `sandbox:deposit:${idempotency}`,
      reference: referenceValue,
      type: 'sandbox_deposit',
      description: 'Sandbox test funding',
      lines: [
        { account_id: CASH, direction: 'debit', amount_kobo: kobo, memo: 'Sandbox funding received' },
        { account_id: `wallet:${ctx.customer.id}`, direction: 'credit', amount_kobo: kobo, memo: 'Customer wallet liability' },
      ],
      metadata: { customer_id: ctx.customer.id, demo: true },
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger posting failed.'] })
  }
  const account = await refreshAccount(env, ctx.account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference: referenceValue, idempotency_key: `deposit:${idempotency}`,
    type: 'deposit', direction: 'credit', amount: toNaira(kobo), balance_after: account.available_balance,
    narration: payload.narration ?? 'Sandbox test funding', metadata: { ledger: 'durable-object', demo: true }, created_at: new Date().toISOString(),
  })
  await audit(env, request, ctx.user.id, 'sandbox.deposit', `Sandbox deposit ${referenceValue}`, { reference: referenceValue, amount: toNaira(kobo) })
  await notifyCustomer(env, ctx.customer.id, 'deposit', 'Deposit received', `₦${toNaira(kobo)} was added to your sandbox wallet.`, { reference: referenceValue, amount: toNaira(kobo) })
  return json({ message: 'Sandbox funds added.', data: { transaction: presentTransaction(transaction), account: presentAccount(account) } }, 201, request)
}

export async function withdraw(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  let kobo: number
  try { kobo = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  if (kobo > MAX_WITHDRAWAL * 100) return validationError(request, { amount: [`The maximum sandbox withdrawal is ₦${MAX_WITHDRAWAL.toLocaleString()}.`] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const existing = await env.DB.prepare('SELECT * FROM sandbox_transactions WHERE idempotency_key = ?').bind(`withdraw:${idempotency}`).first()
  if (existing) return json({ message: 'This sandbox withdrawal was already recorded.', data: { transaction: presentTransaction(existing), account: presentAccount(ctx.account) } }, 200, request)
  if (await ledgerBalance(env, `wallet:${ctx.customer.id}`) < kobo) return validationError(request, { amount: ['Insufficient sandbox balance.'] })

  await ensureCash(env)
  const referenceValue = reference()
  try {
    await ledgerTransfer(env, {
      idempotency_key: `sandbox:withdraw:${idempotency}`, reference: referenceValue,
      from_account_id: `wallet:${ctx.customer.id}`, to_account_id: CASH, amount_kobo: kobo,
      description: payload.narration ?? 'Sandbox withdrawal',
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger transfer failed.'] })
  }
  const account = await refreshAccount(env, ctx.account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference: referenceValue, idempotency_key: `withdraw:${idempotency}`,
    type: 'withdrawal', direction: 'debit', amount: toNaira(kobo), balance_after: account.available_balance,
    narration: payload.narration ?? `Withdrawal to ${payload.destination ?? 'external destination'}`,
    counterparty_name: payload.destination ?? null, metadata: { ledger: 'durable-object', demo: true }, created_at: new Date().toISOString(),
  })
  await audit(env, request, ctx.user.id, 'sandbox.withdraw', `Sandbox withdrawal ${referenceValue}`, { reference: referenceValue, amount: toNaira(kobo) })
  await notifyCustomer(env, ctx.customer.id, 'withdrawal', 'Withdrawal completed', `₦${toNaira(kobo)} was withdrawn from your sandbox wallet.`, { reference: referenceValue, amount: toNaira(kobo) })
  return json({ message: 'Sandbox withdrawal completed.', data: { transaction: presentTransaction(transaction), account: presentAccount(account) } }, 201, request)
}

export async function transfer(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!(await verifyPin(env, ctx.user, payload.transaction_pin))) return validationError(request, { transaction_pin: ['The transaction PIN is incorrect.'] })
  let kobo: number
  try { kobo = toKobo(payload.amount) } catch (error: any) { return validationError(request, { amount: [error.message] }) }
  if (kobo > MAX_TRANSFER * 100) return validationError(request, { amount: [`The maximum sandbox transfer is ₦${MAX_TRANSFER.toLocaleString()}.`] })
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) return validationError(request, { idempotency_key: ['An idempotency key is required.'] })
  const existing = await env.DB.prepare('SELECT * FROM sandbox_transactions WHERE idempotency_key = ?').bind(`transfer:${idempotency}:out`).first()
  if (existing) return json({ message: 'This sandbox transfer was already recorded.', data: { transaction: presentTransaction(existing), account: presentAccount(ctx.account) } }, 200, request)

  const recipient = await env.DB.prepare('SELECT * FROM sandbox_accounts WHERE account_number = ? AND status = ?').bind(String(payload.account_number ?? ''), 'active').first()
  if (!recipient) return validationError(request, { account_number: ['No active sandbox account matches that account number.'] })
  if (recipient.id === ctx.account.id) return validationError(request, { account_number: ['Choose a different recipient account.'] })
  await ensureLedgerAccount(env, `wallet:${recipient.customer_id}`, `Wallet ${recipient.customer_id}`, 'liability', 'credit', 'customer', String(recipient.customer_id))
  if (await ledgerBalance(env, `wallet:${ctx.customer.id}`) < kobo) return validationError(request, { amount: ['Insufficient sandbox balance.'] })

  const referenceValue = reference()
  try {
    await ledgerTransfer(env, {
      idempotency_key: `sandbox:transfer:${idempotency}`, reference: referenceValue,
      from_account_id: `wallet:${ctx.customer.id}`, to_account_id: `wallet:${recipient.customer_id}`,
      amount_kobo: kobo, description: payload.narration ?? `Transfer to ${recipient.account_name}`,
    })
  } catch (error: any) {
    return validationError(request, { amount: [error.message ?? 'Ledger transfer failed.'] })
  }

  const account = await refreshAccount(env, ctx.account)
  const recipientAccount = await refreshAccount(env, recipient)
  const created = new Date().toISOString()
  const out = await recordTransaction(env, {
    account_id: account.id, reference: referenceValue, idempotency_key: `transfer:${idempotency}:out`,
    type: 'transfer_out', direction: 'debit', amount: toNaira(kobo), balance_after: account.available_balance,
    narration: payload.narration ?? `Transfer to ${recipient.account_name}`,
    counterparty_account_id: recipient.id, counterparty_name: recipient.account_name,
    counterparty_account_number: recipient.account_number, metadata: { ledger: 'durable-object', demo: true }, created_at: created,
  })
  await recordTransaction(env, {
    account_id: recipient.id, reference: `${referenceValue}-IN`, idempotency_key: `transfer:${idempotency}:in`,
    type: 'transfer_in', direction: 'credit', amount: toNaira(kobo), balance_after: recipientAccount.available_balance,
    narration: payload.narration ?? `Transfer from ${account.account_name}`,
    counterparty_account_id: account.id, counterparty_name: account.account_name,
    counterparty_account_number: account.account_number, metadata: { ledger: 'durable-object', demo: true }, created_at: created,
  })
  if (payload.save_beneficiary) {
    await env.DB.prepare('INSERT OR IGNORE INTO sandbox_beneficiaries (customer_id, name, account_number, bank_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(ctx.customer.id, recipient.account_name, recipient.account_number, 'Budget S Sandbox', 'active', created, created).run()
  }
  await audit(env, request, ctx.user.id, 'sandbox.transfer', `Sandbox transfer ${referenceValue}`, { reference: referenceValue, amount: toNaira(kobo) })
  await notifyCustomer(env, ctx.customer.id, 'transfer', 'Transfer sent', `₦${toNaira(kobo)} was sent to ${recipient.account_name}.`, { reference: referenceValue, amount: toNaira(kobo) })
  await notifyCustomer(env, recipient.customer_id, 'transfer', 'Transfer received', `₦${toNaira(kobo)} was received from ${account.account_name}.`, { reference: referenceValue, amount: toNaira(kobo) })
  return json({ message: 'Sandbox transfer completed.', data: { transaction: presentTransaction(out), account: presentAccount(account) } }, 201, request)
}

export async function statement(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const from = url.searchParams.get('from') ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  const to = url.searchParams.get('to') ?? new Date().toISOString().slice(0, 10)
  const rows = await env.DB.prepare(
    'SELECT * FROM sandbox_transactions WHERE account_id = ? AND created_at >= ? AND created_at <= ? ORDER BY created_at, id',
  ).bind(ctx.account.id, `${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`).all()
  const items = rows.results ?? []
  const creditsKobo = items.filter((item: any) => item.direction === 'credit').reduce((sum: number, item: any) => sum + storedKobo(item.amount), 0)
  const debitsKobo = items.filter((item: any) => item.direction === 'debit').reduce((sum: number, item: any) => sum + storedKobo(item.amount), 0)
  const closingKobo = storedKobo(ctx.account.available_balance)
  const openingKobo = closingKobo - creditsKobo + debitsKobo
  return json({
    data: {
      from, to,
      opening_balance: toNaira(openingKobo),
      closing_balance: toNaira(closingKobo),
      total_credits: toNaira(creditsKobo),
      total_debits: toNaira(debitsKobo),
      transactions: items.map(presentTransaction),
    },
  }, 200, request)
}

export async function statementDownload(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM sandbox_transactions WHERE account_id = ? ORDER BY created_at, id').bind(ctx.account.id).all()
  const lines = ['Reference,Date,Type,Direction,Amount,Balance,Narration']
  for (const item of rows.results ?? []) {
    const row = [item.reference, item.created_at, item.type, item.direction, item.amount, item.balance_after, item.narration ?? '']
      .map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')
    lines.push(row)
  }
  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="budget-save-statement.csv"',
      'cache-control': 'no-store',
    },
  })
}

export async function pinStatus(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  return json({ data: { set: Boolean(ctx.user.transaction_pin_hash) } }, 200, request)
}

export async function setPin(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (typeof payload.current_password !== 'string' || !(await verifyPassword(env, String(payload.current_password), String(ctx.user.password)))) {
    return validationError(request, { current_password: ['Your account password is incorrect.'] })
  }
  if (typeof payload.pin !== 'string' || !/^\d{4}$/.test(payload.pin)) return validationError(request, { pin: ['The transaction PIN must be exactly 4 digits.'] })
  if (payload.pin !== payload.pin_confirmation) return validationError(request, { pin: ['The PIN confirmation does not match.'] })
  if (['0000', '1111', '1234', '4321', '9999'].includes(payload.pin)) return validationError(request, { pin: ['Choose a less predictable transaction PIN.'] })
  await env.DB.prepare('UPDATE users SET transaction_pin_hash = ?, transaction_pin_set_at = ?, updated_at = ? WHERE id = ?')
    .bind(await hashPassword(env, payload.pin), new Date().toISOString(), new Date().toISOString(), ctx.user.id).run()
  await audit(env, request, ctx.user.id, 'banking.pin_set', 'Transaction PIN set')
  return json({ message: 'Transaction PIN set.' }, 200, request)
}

export async function beneficiaries(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const rows = await env.DB.prepare('SELECT * FROM sandbox_beneficiaries WHERE customer_id = ? ORDER BY id DESC').bind(ctx.customer.id).all()
  return json({ data: rows.results ?? [] }, 200, request)
}

export async function storeBeneficiary(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (!payload.name || !payload.account_number) return validationError(request, { name: ['Name and account number are required.'] })
  const now = new Date().toISOString()
  await env.DB.prepare('INSERT OR IGNORE INTO sandbox_beneficiaries (customer_id, name, account_number, bank_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(ctx.customer.id, payload.name, payload.account_number, payload.bank_name ?? 'Budget S Sandbox', 'active', now, now).run()
  const row = await env.DB.prepare('SELECT * FROM sandbox_beneficiaries WHERE customer_id = ? AND account_number = ?').bind(ctx.customer.id, payload.account_number).first()
  return json({ data: row }, 201, request)
}

export async function destroyBeneficiary(env: Env, request: Request, id: string): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  await env.DB.prepare('DELETE FROM sandbox_beneficiaries WHERE id = ? AND customer_id = ?').bind(id, ctx.customer.id).run()
  return json({ message: 'Beneficiary removed.' }, 200, request)
}
