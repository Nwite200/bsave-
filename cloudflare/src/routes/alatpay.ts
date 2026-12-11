import type { Env } from '../http'
import { clientIp, json, validationError } from '../http'
import { authenticatedCsrfValid } from '../auth/session'
import { customerBankingContext } from './banking'
import {
  AlatPayError, alatpayEnabled, alatpayMode, assertBvn, createStaticWallet, creditCollection,
  presentCollection, presentWallet, syncWallet, validateStaticWallet,
} from '../integrations/alatpay'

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

function errorResponse(env: Env, request: Request, error: unknown): Response {
  if (error instanceof AlatPayError) return json({ message: error.message, error: error.code }, error.status, request)
  return json({ message: 'The ALATPay request could not be completed.' }, 502, request)
}

export async function overview(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const wallet: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE customer_id = ?').bind(ctx.customer.id).first()
  const kyc: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(ctx.customer.id).first()
  const summary: any = await env.DB.prepare(
    'SELECT COUNT(*) AS collections, COALESCE(SUM(amount), 0) AS total, MAX(paid_at) AS last FROM alatpay_collections WHERE customer_id = ? AND credited_at IS NOT NULL',
  ).bind(ctx.customer.id).first()
  return json({
    data: {
      enabled: alatpayEnabled(env),
      mode: alatpayMode(env),
      mock: alatpayMode(env) === 'mock',
      bank_name: String(env.ALATPAY_BANK_NAME ?? 'Wema Bank'),
      bank_code: String(env.ALATPAY_BANK_CODE ?? '035'),
      wallet: wallet ? await presentWallet(env, wallet) : null,
      summary: {
        total_collected: Number(summary?.total ?? 0).toFixed(2),
        collections: Number(summary?.collections ?? 0),
        last_collection_at: summary?.last ?? null,
      },
      setup: {
        kyc_status: ctx.customer.kyc_status,
        kyc_verified: ctx.customer.kyc_status === 'verified',
        bvn_on_file: Boolean(kyc?.bvn_fingerprint),
        bvn_last4: kyc?.bvn_last4 ?? null,
        can_create: alatpayEnabled(env) && ctx.customer.kyc_status === 'verified' && Boolean(kyc?.bvn_fingerprint) && wallet?.status !== 'active',
      },
    },
  }, 200, request)
}

export async function createWallet(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  if (payload.consent !== true) return validationError(request, { consent: ['Consent is required to create a dedicated account.'] })
  const bvn = String(payload.bvn ?? '')
  if (!alatpayEnabled(env)) return json({ message: 'ALATPay collections are not configured in this environment.' }, 423, request)

  try {
    await assertBvn(env, ctx.customer, bvn)
  } catch (error) {
    return errorResponse(env, request, error)
  }

  const existing: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE customer_id = ?').bind(ctx.customer.id).first()
  if (existing?.status === 'active') return validationError(request, { wallet: ['Your dedicated account is already active.'] })
  if (existing?.status === 'otp_pending') return validationError(request, { otp: ['An OTP was already sent. Enter the OTP to finish setting up your account.'] })

  let response: any
  try {
    response = await createStaticWallet(env, bvn, payload.email ? String(payload.email) : ctx.customer.email)
  } catch (error) {
    return errorResponse(env, request, error)
  }
  const staticWalletId = String(response.id ?? response.staticWalletId ?? '')
  const trackingId = String(response.otpTrackingID ?? response.trackingId ?? '')
  if (!staticWalletId || !trackingId) return json({ message: 'ALATPay did not return a wallet setup reference.' }, 502, request)

  const now = new Date().toISOString()
  const wallet = await env.DB.prepare(`
    INSERT INTO alatpay_wallets (customer_id, business_id, static_wallet_id, otp_tracking_id, account_number, account_name,
      bank_name, bank_code, wallet_type, status, metadata, created_at, updated_at)
    VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, 1, 'otp_pending', ?, ?, ?)
    ON CONFLICT(customer_id) DO UPDATE SET static_wallet_id = excluded.static_wallet_id, otp_tracking_id = excluded.otp_tracking_id,
      status = 'otp_pending', last_error = NULL, metadata = excluded.metadata, updated_at = excluded.updated_at
    RETURNING *
  `).bind(
    ctx.customer.id, String(env.ALATPAY_BUSINESS_ID ?? 'staging-mock'), staticWalletId, trackingId,
    String(env.ALATPAY_BANK_NAME ?? 'Wema Bank'), String(env.ALATPAY_BANK_CODE ?? '035'),
    JSON.stringify({ mock: alatpayMode(env) === 'mock', provider_message: response.message ?? null }), now, now,
  ).first()
  await audit(env, request, ctx.user.id, 'alatpay.wallet.created', 'ALATPay static wallet requested', { wallet_id: (wallet as any)?.id, mock: alatpayMode(env) === 'mock' })
  return json({
    message: String(response.message ?? 'An OTP has been sent to the phone number linked to your BVN.'),
    data: await presentWallet(env, wallet),
  }, 201, request)
}

export async function verifyWallet(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const payload = await body(request)
  const otp = String(payload.otp ?? '')
  if (!/^\d{6}$/.test(otp)) return validationError(request, { otp: ['Enter the 6-digit OTP.'] })
  const wallet: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE customer_id = ?').bind(ctx.customer.id).first()
  if (!wallet) return validationError(request, { otp: ['Start the account setup first.'] })
  if (wallet.status === 'active') return json({ message: 'Your account is already active.', data: await presentWallet(env, wallet) }, 200, request)

  let response: any
  try {
    response = await validateStaticWallet(env, wallet.static_wallet_id, otp, wallet.otp_tracking_id)
  } catch (error) {
    return errorResponse(env, request, error)
  }
  const accountNumber = String(response.accountNumber ?? response.data?.accountNumber ?? '')
  if (!accountNumber) return json({ message: 'ALATPay did not return an account number.' }, 502, request)
  const now = new Date().toISOString()
  const updated = await env.DB.prepare(`
    UPDATE alatpay_wallets SET account_number = ?, account_name = ?, status = 'active', last_error = NULL,
      metadata = ?, updated_at = ? WHERE id = ? RETURNING *
  `).bind(
    accountNumber,
    String(response.accountName ?? response.data?.accountName ?? ctx.customer.first_name ?? 'Budget Save customer'),
    JSON.stringify({ ...(wallet.metadata ? JSON.parse(wallet.metadata) : {}), verified_at: now, mock: alatpayMode(env) === 'mock' }),
    now, wallet.id,
  ).first()
  await audit(env, request, ctx.user.id, 'alatpay.wallet.activated', 'ALATPay static wallet activated', { wallet_id: wallet.id })
  return json({ message: 'Your dedicated account is ready.', data: await presentWallet(env, updated) }, 200, request)
}

export async function sync(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  if (!(await authenticatedCsrfValid(request, ctx.session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const wallet: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE customer_id = ?').bind(ctx.customer.id).first()
  if (!wallet || wallet.status !== 'active') return validationError(request, { wallet: ['Your dedicated account is not active yet.'] })
  try {
    const result = await syncWallet(env, wallet)
    const fresh: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE id = ?').bind(wallet.id).first()
    return json({
      message: result.credited > 0 ? `${result.credited} new payment(s) credited.` : 'No new payments found.',
      data: result,
      overview: { wallet: await presentWallet(env, fresh) },
    }, 200, request)
  } catch (error) {
    return errorResponse(env, request, error)
  }
}

export async function collections(env: Env, request: Request): Promise<Response> {
  const ctx = await customerBankingContext(env, request)
  if (ctx instanceof Response) return ctx
  const url = new URL(request.url)
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1))
  const perPage = Math.min(50, Math.max(5, Number(url.searchParams.get('per_page') ?? 20)))
  const total: any = await env.DB.prepare('SELECT COUNT(*) AS count FROM alatpay_collections WHERE customer_id = ?').bind(ctx.customer.id).first()
  const rows = await env.DB.prepare('SELECT * FROM alatpay_collections WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .bind(ctx.customer.id, perPage, (page - 1) * perPage).all()
  return json({
    data: (rows.results ?? []).map(presentCollection),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(Number(total?.count ?? 0) / perPage)), per_page: perPage, total: Number(total?.count ?? 0) },
  }, 200, request)
}

function collectValues(payload: unknown, keys: Set<string>, found: string[] = []): string[] {
  if (!payload || typeof payload !== 'object') return found
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (value && typeof value === 'object') collectValues(value, keys, found)
    else if ((typeof value === 'string' || typeof value === 'number') && keys.has(key.toLowerCase())) found.push(String(value))
  }
  return found
}

export async function webhook(env: Env, request: Request): Promise<Response> {
  const raw = await request.text()
  const signature = request.headers.get('x-signature') ?? ''
  const secret = String(env.ALATPAY_WEBHOOK_SECRET ?? '')
  let signatureValid = false
  if (secret && signature) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw))
    let binary = ''
    for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte)
    signatureValid = btoa(binary) === signature.trim()
  }
  let payload: any = {}
  try { payload = JSON.parse(raw) } catch { payload = { raw: raw.slice(0, 4000) } }
  const now = new Date().toISOString()
  const stored: any = await env.DB.prepare(`INSERT INTO alatpay_webhook_events (event_type, signature_valid, ip, payload, headers, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(String(payload.event ?? payload.eventType ?? payload.type ?? payload.notificationType ?? '').slice(0, 80),
      signatureValid ? 1 : 0, clientIp(request), JSON.stringify(payload).slice(0, 20000),
      JSON.stringify({ 'content-type': request.headers.get('content-type'), 'user-agent': request.headers.get('user-agent')?.slice(0, 300) }), now, now).first()
  const eventId = stored?.id

  if (!signatureValid) {
    await env.DB.prepare('UPDATE alatpay_webhook_events SET error = ?, updated_at = ? WHERE id = ?').bind('Invalid webhook signature', now, eventId).run()
    return json({ status: false, message: 'Invalid signature' }, 401, request)
  }

  const values = [...new Set(collectValues(payload, new Set([
    'staticaccountid', 'staticwalletid', 'walletid', 'static_account_id', 'static_wallet_id',
    'accountnumber', 'virtualbankaccountnumber', 'ngnvirtualbankaccountnumber',
  ])))].filter(Boolean)
  let wallet: any = null
  for (const value of values) {
    wallet = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE static_wallet_id = ? OR account_number = ? LIMIT 1').bind(value, value).first()
    if (wallet) break
  }
  if (!wallet) {
    await env.DB.prepare('UPDATE alatpay_webhook_events SET processed_at = ?, error = ?, updated_at = ? WHERE id = ?')
      .bind(now, 'No matching ALATPay wallet', now, eventId).run()
    return json({ status: true, message: 'Ignored' }, 200, request)
  }
  try {
    const result = await syncWallet(env, wallet)
    await env.DB.prepare('UPDATE alatpay_webhook_events SET processed_at = ?, updated_at = ? WHERE id = ?').bind(now, now, eventId).run()
    return json({ status: true, message: 'Processed', data: result }, 200, request)
  } catch (error: any) {
    await env.DB.prepare('UPDATE alatpay_webhook_events SET error = ?, updated_at = ? WHERE id = ?')
      .bind(String(error?.message ?? 'Processing failed').slice(0, 500), now, eventId).run()
    return json({ status: false, message: 'Processing failed' }, 500, request)
  }
}

export async function simulateCollection(env: Env, request: Request): Promise<Response> {
  const token = request.headers.get('x-staging-token')
  if (!env.STAGING_TOKEN || token !== env.STAGING_TOKEN) return json({ error: 'unauthorized' }, 401, request)
  const payload = await body(request)
  const wallet: any = await env.DB.prepare('SELECT * FROM alatpay_wallets WHERE id = ? OR customer_id = ?').bind(Number(payload.wallet_id ?? 0), Number(payload.customer_id ?? 0)).first()
  if (!wallet || wallet.status !== 'active') return json({ message: 'Active ALATPay wallet not found.' }, 404, request)
  try {
    const result = await creditCollection(env, wallet, {
      staticAccountTransactionId: String(payload.provider_transaction_id ?? `SIM-${Date.now()}`),
      amount: payload.amount,
      narration: payload.narration ?? 'Staging simulated bank transfer',
      channel: 'Simulated transfer',
      status: 1,
      transactionDate: new Date().toISOString(),
    }, { mock: true })
    return json({ ok: true, ...result, staging_only: true }, result.duplicate ? 200 : 201, request)
  } catch (error) {
    return errorResponse(env, request, error)
  }
}
