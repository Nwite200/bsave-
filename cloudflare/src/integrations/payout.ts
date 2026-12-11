import type { Env } from '../http'
import { ensureLedgerAccount, ledgerBalance, ledgerPost, ledgerReverse } from '../banking/ledger'
import { presentAccount, toKobo, toNaira } from '../banking/present'
import { recordTransaction } from '../routes/banking'
import { refreshAccount } from '../routes/banking'

const PAYOUT_CLEARING = 'platform:payout_clearing'
const PAYOUT_FEES = 'platform:fees'
const PAYOUT_CASH = 'platform:cash'

export class PayoutError extends Error {
  constructor(message: string, public readonly status = 422, public readonly code = 'PAYOUT_ERROR') {
    super(message)
  }
}

export function payoutMode(env: Env): 'disabled' | 'mock' | 'live' {
  const mode = String(env.WEMA_PAYOUT_MODE ?? 'disabled').toLowerCase()
  if (mode === 'mock' && env.ENVIRONMENT === 'production') return 'disabled'
  if (mode === 'mock' || mode === 'live') return mode
  return 'disabled'
}

export function payoutVerified(env: Env): boolean {
  return String(env.WEMA_PAYOUT_VERIFIED ?? 'false').toLowerCase() === 'true'
}

export function payoutConfigured(env: Env): boolean {
  return Boolean(env.WEMA_PAYOUT_BASE_URL && env.WEMA_PAYOUT_USERNAME && env.WEMA_PAYOUT_PASSWORD && env.WEMA_PAYOUT_VENDOR_ID)
}

export function payoutEnabled(env: Env): boolean {
  const mode = payoutMode(env)
  if (mode === 'mock') return true
  if (mode === 'live') return payoutVerified(env) && payoutConfigured(env)
  return false
}

export function assertPayoutEnabled(env: Env): void {
  if (payoutEnabled(env)) return
  throw new PayoutError(
    payoutMode(env) === 'mock'
      ? 'Wema payouts are not enabled in this environment.'
      : 'Wema payouts are not verified yet. Confirm the official payout specification and credentials before enabling live payouts.',
    423,
    'PAYOUT_NOT_ENABLED',
  )
}

export function payoutConfig(env: Env): Record<string, unknown> {
  return {
    enabled: payoutEnabled(env),
    provider: 'wema',
    mode: payoutMode(env),
    environment: String(env.WEMA_PAYOUT_ENVIRONMENT ?? 'sandbox'),
    verified: payoutVerified(env),
    configured: payoutConfigured(env),
    mock: payoutMode(env) === 'mock',
    live_calls: false,
    currency: 'NGN',
    min_amount: Number(env.WEMA_PAYOUT_MIN_AMOUNT ?? '100.00').toFixed(2),
    max_amount: Number(env.WEMA_PAYOUT_MAX_AMOUNT ?? '1000000.00').toFixed(2),
    fee: Number(env.WEMA_PAYOUT_FEE ?? '0.00').toFixed(2),
  }
}

const MOCK_BANKS = [
  { code: '035', name: 'Wema Bank' },
  { code: '044', name: 'Access Bank' },
  { code: '058', name: 'Guaranty Trust Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '057', name: 'Zenith Bank' },
  { code: '033', name: 'United Bank for Africa' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '232', name: 'Sterling Bank' },
]

export function payoutBanks(env: Env): Array<{ code: string; name: string }> {
  if (!payoutEnabled(env)) return []
  if (payoutMode(env) === 'mock') return MOCK_BANKS
  return []
}

export function nameEnquiry(env: Env, bankCode: string, accountNumber: string): Record<string, string> {
  assertPayoutEnabled(env)
  if (!/^\d{10}$/.test(accountNumber)) throw new PayoutError('Enter a valid 10-digit NUBAN account number.', 422, 'PAYOUT_ACCOUNT')
  if (payoutMode(env) === 'mock') {
    const bank = MOCK_BANKS.find((row) => row.code === bankCode)
    return {
      bank_code: bankCode,
      bank_name: bank?.name ?? 'Bank',
      account_number: accountNumber,
      account_name: `TEST ACCOUNT ${accountNumber.slice(-4)}`,
    }
  }
  throw new PayoutError('Live Wema name enquiry is not enabled until the payout schema is verified.', 423, 'PAYOUT_NOT_VERIFIED')
}

function moneyKobo(value: unknown): number {
  const raw = String(value ?? '0').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new PayoutError('Enter a valid amount with at most 2 decimal places.', 422, 'PAYOUT_AMOUNT')
  const [whole, fraction = ''] = raw.split('.')
  const kobo = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(kobo) || kobo < 0) throw new PayoutError('Enter a valid amount.', 422, 'PAYOUT_AMOUNT')
  return kobo
}

function redactedPayload(data: Record<string, unknown>): string {
  return JSON.stringify({
    bank_code: data.bank_code,
    account_last4: String(data.account_number ?? '').slice(-4),
    amount: data.amount,
    fee: data.fee,
  })
}

async function event(env: Env, payoutId: number, name: string, from: string | null, to: string, message: string, actorId: number | null, payload?: unknown) {
  const now = new Date().toISOString()
  await env.DB.prepare(`INSERT INTO payout_events (payout_request_id, event, from_status, to_status, message, payload, actor_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(payoutId, name, from, to, message, payload ? JSON.stringify(payload) : null, actorId, now, now).run()
}

export async function presentPayout(env: Env, payout: any): Promise<Record<string, unknown>> {
  const events = await env.DB.prepare('SELECT * FROM payout_events WHERE payout_request_id = ? ORDER BY id').bind(payout.id).all()
  return {
    id: payout.id,
    reference: payout.reference,
    type: payout.type,
    bank_code: payout.bank_code,
    bank_name: payout.bank_name,
    account_number: payout.account_number,
    account_name: payout.account_name,
    amount: Number(payout.amount).toFixed(2),
    fee: Number(payout.fee).toFixed(2),
    narration: payout.narration,
    status: payout.status,
    provider: payout.provider,
    provider_reference: payout.provider_reference,
    provider_status: payout.provider_status,
    provider_message: payout.provider_message,
    attempts: payout.attempts,
    mock: Boolean(payout.is_mock),
    reserved_at: payout.reserved_at,
    submitted_at: payout.submitted_at,
    completed_at: payout.completed_at,
    reversed_at: payout.reversed_at,
    created_at: payout.created_at,
    events: (events.results ?? []).map((row: any) => ({
      event: row.event, from_status: row.from_status, to_status: row.to_status, message: row.message, created_at: row.created_at,
    })),
  }
}

export async function createPayout(env: Env, request: Request, ctx: any, payload: Record<string, any>): Promise<{ payout: any; created: boolean }> {
  assertPayoutEnabled(env)
  if (payoutMode(env) === 'live') throw new PayoutError('Live Wema payouts are not enabled until the payout schema is verified.', 423, 'PAYOUT_NOT_VERIFIED')

  const amount = toKobo(payload.amount)
  const fee = moneyKobo(env.WEMA_PAYOUT_FEE ?? '0.00')
  const total = amount + fee
  const min = toKobo(env.WEMA_PAYOUT_MIN_AMOUNT ?? '100.00')
  const max = toKobo(env.WEMA_PAYOUT_MAX_AMOUNT ?? '1000000.00')
  if (amount < min) throw new PayoutError(`The minimum withdrawal is ₦${toNaira(min)}.`, 422, 'PAYOUT_MIN')
  if (amount > max) throw new PayoutError(`The maximum withdrawal is ₦${toNaira(max)}.`, 422, 'PAYOUT_MAX')
  if (!/^\d{10}$/.test(String(payload.account_number ?? ''))) throw new PayoutError('Enter a valid 10-digit NUBAN account number.', 422, 'PAYOUT_ACCOUNT')
  const idempotency = String(payload.idempotency_key ?? '')
  if (idempotency.length < 8) throw new PayoutError('An idempotency key is required.', 422, 'PAYOUT_IDEMPOTENCY')

  const existing: any = await env.DB.prepare('SELECT * FROM payout_requests WHERE idempotency_key = ?').bind(idempotency).first()
  if (existing) return { payout: existing, created: false }

  const available = await ledgerBalance(env, `wallet:${ctx.customer.id}`)
  if (available < total) throw new PayoutError('Insufficient available balance for this withdrawal.', 422, 'PAYOUT_FUNDS')

  const reference = `WDR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
  const now = new Date().toISOString()
  const account = await refreshAccount(env, ctx.account)
  const payout: any = await env.DB.prepare(`
    INSERT INTO payout_requests (reference, idempotency_key, customer_id, user_id, sandbox_account_id, type, bank_code, bank_name,
      account_number, account_name, amount, fee, narration, status, provider, request_payload, is_mock, reserved_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'withdrawal', ?, ?, ?, ?, ?, ?, ?, 'pending', 'wema', ?, ?, ?, ?, ?) RETURNING *
  `).bind(
    reference, idempotency, ctx.customer.id, ctx.user.id, account.id,
    String(payload.bank_code), String(payload.bank_name), String(payload.account_number), String(payload.account_name),
    toNaira(amount), toNaira(fee), payload.narration ? String(payload.narration).slice(0, 200) : null,
    redactedPayload({ bank_code: payload.bank_code, account_number: payload.account_number, amount: toNaira(amount), fee: toNaira(fee) }),
    payoutMode(env) === 'mock' ? 1 : 0, now, now, now,
  ).first()

  await ensureLedgerAccount(env, PAYOUT_CLEARING, 'Payout clearing', 'liability', 'credit')
  if (fee > 0) await ensureLedgerAccount(env, PAYOUT_FEES, 'Fee income', 'income', 'credit')
  const lines = [
    { account_id: `wallet:${ctx.customer.id}`, direction: 'debit', amount_kobo: total, memo: 'Customer wallet' },
    { account_id: PAYOUT_CLEARING, direction: 'credit', amount_kobo: amount, memo: 'Payout clearing' },
    ...(fee > 0 ? [{ account_id: PAYOUT_FEES, direction: 'credit', amount_kobo: fee, memo: 'Withdrawal fee' }] : []),
  ]
  let reservation: any
  try {
    reservation = await ledgerPost(env, {
      idempotency_key: `payout:${reference}:reserve`, reference: `${reference}-RSV`, type: 'payout_reserved',
      description: `Withdrawal reserved · ${reference}`, lines,
      metadata: { payout_id: payout.id, customer_id: ctx.customer.id, mock: payoutMode(env) === 'mock' },
    })
  } catch (error: any) {
    await env.DB.prepare("UPDATE payout_requests SET status = 'failed', provider_message = ?, updated_at = ? WHERE id = ?")
      .bind(String(error?.message ?? 'Ledger reservation failed.').slice(0, 500), now, payout.id).run()
    throw new PayoutError(error?.message ?? 'Ledger reservation failed.', 422, 'PAYOUT_LEDGER')
  }

  const refreshed = await refreshAccount(env, account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference: `${reference}-W`, idempotency_key: `payout:${reference}:wallet`,
    type: 'withdrawal', direction: 'debit', amount: toNaira(total), balance_after: refreshed.available_balance,
    status: 'pending', narration: `Withdrawal to ${String(payload.bank_name)} · ${String(payload.account_number).slice(-4)}`,
    metadata: { payout_id: payout.id, payout_reference: reference, fee: toNaira(fee), mock: payoutMode(env) === 'mock' },
    created_at: now,
  })
  const reserved = await env.DB.prepare('UPDATE payout_requests SET wallet_transaction_id = ?, ledger_entry_id = ?, updated_at = ? WHERE id = ? RETURNING *')
    .bind(transaction.id, reservation.entry?.id ?? null, now, payout.id).first()
  await event(env, payout.id, 'created', null, 'pending', 'Withdrawal reserved and queued for the bank.', ctx.user.id)
  const submitted = await submitMock(env, reserved, reservation.entry?.id)
  return { payout: submitted, created: true }
}

export async function submitMock(env: Env, payout: any, entryId?: string | null): Promise<any> {
  const now = new Date().toISOString()
  const processing = await env.DB.prepare("UPDATE payout_requests SET status = 'processing', attempts = attempts + 1, submitted_at = ?, updated_at = ? WHERE id = ? RETURNING *")
    .bind(now, now, payout.id).first() as any
  await event(env, payout.id, 'submitted', 'pending', 'processing', 'Submitted to the payout provider.', null)

  if (String(payout.account_number).endsWith('0000')) {
    return failPayout(env, processing, 'Simulated bank decline.', entryId)
  }
  if (String(payout.account_number).endsWith('9999')) {
    await env.DB.prepare("UPDATE payout_requests SET provider_status = 'PENDING', provider_message = ?, updated_at = ? WHERE id = ?")
      .bind('Simulated timeout. Reconcile to confirm.', now, payout.id).run()
    return env.DB.prepare('SELECT * FROM payout_requests WHERE id = ?').bind(payout.id).first()
  }
  return succeedPayout(env, processing)
}

export async function succeedPayout(env: Env, payout: any): Promise<any> {
  if (payout.status === 'successful') return payout
  if (['failed', 'reversed'].includes(payout.status)) return payout
  const now = new Date().toISOString()
  const amount = toKobo(payout.amount)
  await ensureLedgerAccount(env, PAYOUT_CASH, 'Cash settlement', 'asset', 'debit')
  await ensureLedgerAccount(env, PAYOUT_CLEARING, 'Payout clearing', 'liability', 'credit')
  await ledgerPost(env, {
    idempotency_key: `payout:${payout.reference}:settle`, reference: `${payout.reference}-SET`, type: 'payout_settled',
    description: `Withdrawal settled · ${payout.reference}`,
    lines: [
      { account_id: PAYOUT_CLEARING, direction: 'debit', amount_kobo: amount, memo: 'Payout clearing' },
      { account_id: PAYOUT_CASH, direction: 'credit', amount_kobo: amount, memo: 'Cash at bank' },
    ],
    metadata: { payout_id: payout.id, mock: Boolean(payout.is_mock) },
  })
  if (payout.wallet_transaction_id) {
    await env.DB.prepare("UPDATE sandbox_transactions SET status = 'completed', updated_at = ? WHERE id = ?").bind(now, payout.wallet_transaction_id).run()
  }
  const updated = await env.DB.prepare(`UPDATE payout_requests SET status = 'successful', provider_reference = ?, provider_status = '00',
    provider_message = ?, response_payload = ?, completed_at = ?, updated_at = ? WHERE id = ? RETURNING *`)
    .bind(`MOCK-${payout.reference}`, 'Simulated transfer successful.', JSON.stringify({ mock: true, provider_status: '00' }), now, now, payout.id).first()
  await event(env, payout.id, 'settled', 'processing', 'successful', 'Simulated transfer successful.', null, { mock: true })
  return updated
}

export async function failPayout(env: Env, payout: any, message: string, entryId?: string | null): Promise<any> {
  const now = new Date().toISOString()
  try {
    if (entryId) {
      await ledgerReverse(env, { entry_id: entryId, idempotency_key: `payout:${payout.reference}:reverse`, description: `Reverse failed withdrawal ${payout.reference}` })
    }
  } catch {
    // If reversal fails the payout remains failed but the ledger reconciliation job will surface it.
  }
  if (payout.wallet_transaction_id) {
    await env.DB.prepare("UPDATE sandbox_transactions SET status = 'failed', updated_at = ? WHERE id = ?").bind(now, payout.wallet_transaction_id).run()
  }
  const updated = await env.DB.prepare(`UPDATE payout_requests SET status = 'failed', provider_status = 'FAILED', provider_message = ?,
    response_payload = ?, completed_at = ?, updated_at = ? WHERE id = ? RETURNING *`)
    .bind(message.slice(0, 500), JSON.stringify({ mock: true, provider_status: 'FAILED' }), now, now, payout.id).first()
  await event(env, payout.id, 'failed', 'processing', 'failed', message, null)
  return updated
}

export async function reconcilePayout(env: Env, payout: any): Promise<any> {
  if (['successful', 'failed', 'reversed'].includes(payout.status)) return payout
  assertPayoutEnabled(env)
  if (payoutMode(env) === 'mock') {
    if (String(payout.account_number).endsWith('0000')) return failPayout(env, payout, 'Simulated bank decline.', payout.ledger_entry_id)
    return succeedPayout(env, payout)
  }
  throw new PayoutError('Live Wema status checks are not enabled until the payout schema is verified.', 423, 'PAYOUT_NOT_VERIFIED')
}

export { presentAccount }
