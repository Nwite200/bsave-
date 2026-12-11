import type { Env } from '../http'
import { hmacSha256Hex } from '../auth/crypto'
import { ensureAccount, recordTransaction, refreshAccount } from '../routes/banking'
import { ensureLedgerAccount, ledgerBalance, ledgerPost } from '../banking/ledger'
import { presentAccount, toKobo, toNaira } from '../banking/present'

export const ALATPAY_CASH = 'platform:cash'

export class AlatPayError extends Error {
  constructor(message: string, public readonly status = 422, public readonly code = 'ALATPAY_ERROR') {
    super(message)
  }
}

export function alatpayMode(env: Env): 'disabled' | 'mock' | 'live' {
  const mode = String(env.ALATPAY_MODE ?? 'disabled').toLowerCase()
  if (mode === 'mock' && env.ENVIRONMENT === 'production') return 'disabled'
  if (mode === 'mock' || mode === 'live') return mode
  return 'disabled'
}

export function alatpayEnabled(env: Env): boolean {
  const mode = alatpayMode(env)
  if (mode === 'mock') return true
  if (mode === 'live') return Boolean(env.ALATPAY_BUSINESS_ID && env.ALATPAY_SECRET_KEY && env.ALATPAY_BASE_URL)
  return false
}

export function assertAlatPayEnabled(env: Env): void {
  if (!alatpayEnabled(env)) throw new AlatPayError('ALATPay collections are not configured in this environment.', 423, 'ALATPAY_NOT_ENABLED')
}

async function providerRequest(env: Env, path: string, method = 'GET', payload?: unknown): Promise<any> {
  assertAlatPayEnabled(env)
  if (alatpayMode(env) === 'mock') throw new AlatPayError('Mock ALATPay has no remote provider calls.', 422, 'ALATPAY_MOCK')
  const url = new URL(`${String(env.ALATPAY_BASE_URL).replace(/\/$/, '')}${path}`)
  if (method === 'GET' && payload) {
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    }
  }
  const response = await fetch(url.toString(), {
    method,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'Ocp-Apim-Subscription-Key': String(env.ALATPAY_SECRET_KEY ?? ''),
    },
    body: method === 'GET' ? undefined : JSON.stringify(payload ?? {}),
  })
  const json: any = await response.json().catch(() => ({}))
  if (!response.ok || json?.status === false) {
    throw new AlatPayError(String(json?.message ?? json?.error ?? 'ALATPay request failed.'), 422, 'ALATPAY_PROVIDER')
  }
  return json
}

export async function createStaticWallet(env: Env, bvn: string, email?: string | null): Promise<any> {
  assertAlatPayEnabled(env)
  if (alatpayMode(env) === 'mock') {
    return {
      id: crypto.randomUUID(),
      otpTrackingID: crypto.randomUUID(),
      message: 'Mock ALATPay OTP issued. Use 123456 in staging.',
      accountNumber: null,
      accountName: null,
      mock: true,
    }
  }
  return providerRequest(env, '/alatpay-wallet/api/v1/staticaccount', 'POST', {
    businessId: String(env.ALATPAY_BUSINESS_ID ?? ''),
    staticWalletType: 1,
    bvn,
    ...(email ? { email } : {}),
  })
}

export async function validateStaticWallet(env: Env, staticWalletId: string, otp: string, trackingId: string): Promise<any> {
  assertAlatPayEnabled(env)
  if (alatpayMode(env) === 'mock') {
    if (!/^\d{6}$/.test(otp)) throw new AlatPayError('Enter the 6-digit OTP.', 422, 'ALATPAY_OTP')
    const digits = String(Date.now()).slice(-8).padStart(8, '0')
    return {
      id: staticWalletId,
      accountNumber: `035${digits}`,
      accountName: 'Budget Save Sandbox Static Wallet',
      phoneNumber: null,
      mock: true,
    }
  }
  return providerRequest(env, '/alatpay-wallet/api/v1/staticaccount/validateAndCreate', 'POST', {
    staticWalletId,
    businessId: String(env.ALATPAY_BUSINESS_ID ?? ''),
    otp,
    trackingId,
  })
}

export async function collectionHistory(env: Env, staticWalletId: string, page = 1, limit = 50): Promise<any> {
  assertAlatPayEnabled(env)
  if (alatpayMode(env) === 'mock') {
    return { staticAccountTransactionResponses: [], pagingData: { currentPage: page, totalPages: 0, hasNext: false } }
  }
  return providerRequest(env, '/alatpay-wallet/api/v1/staticaccount/collectionhistory', 'GET', {
    PageNumber: page,
    Limit: limit,
    Status: 1,
    StaticAccountId: staticWalletId,
    PageSize: limit,
  })
}

export async function assertBvn(env: Env, customer: any, bvn: string): Promise<void> {
  if (!/^\d{11}$/.test(bvn)) throw new AlatPayError('Enter a valid 11-digit BVN.', 422, 'ALATPAY_BVN')
  if (customer.kyc_status !== 'verified') throw new AlatPayError('Complete KYC verification before creating your dedicated account.', 422, 'ALATPAY_KYC')
  const kyc: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(customer.id).first()
  if (!kyc?.bvn_fingerprint) throw new AlatPayError('Add your BVN to your KYC profile before creating your dedicated account.', 422, 'ALATPAY_BVN')
  const secret = String(env.KYC_FINGERPRINT_KEY ?? '')
  if (!secret) throw new AlatPayError('KYC fingerprint key is not configured.', 500, 'ALATPAY_CONFIG')
  const fingerprint = await hmacSha256Hex(bvn, secret)
  if (fingerprint !== String(kyc.bvn_fingerprint)) throw new AlatPayError('This BVN does not match the BVN on your verified KYC profile.', 422, 'ALATPAY_BVN')
}

function statusSuccessful(status: unknown): boolean {
  if (typeof status === 'boolean') return status
  if (typeof status === 'number') return status === 1
  if (/^\d+$/.test(String(status))) return Number(status) === 1
  return ['1', 'success', 'successful', 'completed', 'credited', 'true'].includes(String(status).toLowerCase())
}

function safeRaw(row: Record<string, unknown>): Record<string, unknown> {
  const clone = { ...row }
  delete clone.bvn
  delete clone.accountNumber
  delete clone.phoneNumber
  return clone
}

export async function creditCollection(env: Env, wallet: any, row: Record<string, any>, { mock = false } = {}): Promise<{ credited: boolean; duplicate: boolean; amount: string; collection: any }> {
  const providerId = String(row.staticAccountTransactionId ?? row.id ?? row.transactionId ?? '')
  if (!providerId) throw new AlatPayError('Collection has no provider transaction id.', 422, 'ALATPAY_COLLECTION')
  if (!statusSuccessful(row.status ?? 1)) throw new AlatPayError('Collection is not successful.', 422, 'ALATPAY_COLLECTION')
  const amount = toKobo(row.amount)
  if (amount <= 0) throw new AlatPayError('Collection amount must be greater than zero.', 422, 'ALATPAY_COLLECTION')

  const existing: any = await env.DB.prepare('SELECT * FROM alatpay_collections WHERE provider_transaction_id = ?').bind(providerId).first()
  if (existing?.credited_at) return { credited: false, duplicate: true, amount: '0.00', collection: existing }

  const now = new Date().toISOString()
  let collection = existing
  if (!collection) {
    collection = await env.DB.prepare(`INSERT INTO alatpay_collections
      (alatpay_wallet_id, customer_id, provider_transaction_id, amount, narration, channel, status, paid_at, raw, is_mock, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?) RETURNING *`)
      .bind(wallet.id, wallet.customer_id, providerId, toNaira(amount),
        String(row.narration ?? 'ALATPay bank transfer').slice(0, 200),
        String(row.channel ?? 'Bank Transfer').slice(0, 80),
        row.transactionDate ?? row.paidAt ?? now,
        JSON.stringify(safeRaw(row)), mock ? 1 : 0, now, now).first()
  }

  const customer: any = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(wallet.customer_id).first()
  if (!customer) throw new AlatPayError('Customer not found for this wallet.', 404, 'ALATPAY_CUSTOMER')
  const account = await ensureAccount(env, customer)
  await ensureLedgerAccount(env, ALATPAY_CASH, 'Cash settlement', 'asset', 'debit')
  const walletAccount = `wallet:${wallet.customer_id}`
  const balance = await ledgerBalance(env, walletAccount)
  if (balance + amount > 5_000_000 * 100) throw new AlatPayError('This sandbox wallet has reached its test funding limit.', 422, 'ALATPAY_LIMIT')

  const result = await ledgerPost(env, {
    idempotency_key: `alatpay:collection:${providerId}`,
    reference: `ALAT-${providerId}`.slice(0, 100),
    type: 'alatpay_collection',
    description: `ALATPay collection ${providerId}`,
    lines: [
      { account_id: ALATPAY_CASH, direction: 'debit', amount_kobo: amount, memo: 'ALATPay/Wema collection' },
      { account_id: walletAccount, direction: 'credit', amount_kobo: amount, memo: 'Customer wallet liability' },
    ],
    metadata: { provider: 'alatpay', collection_id: collection.id, mock, demo: true },
  })
  const refreshed = await refreshAccount(env, account)
  const transaction = await recordTransaction(env, {
    account_id: account.id, reference: `ALT-${providerId}`.slice(0, 100),
    idempotency_key: `alatpay:collection:${providerId}:wallet`, type: 'deposit', direction: 'credit',
    amount: toNaira(amount), balance_after: refreshed.available_balance,
    narration: `Bank transfer · ${String(row.narration ?? 'ALATPay collection')}`,
    metadata: { provider: 'alatpay', collection_id: collection.id, provider_transaction_id: providerId, account_number: wallet.account_number, mock, demo: true },
    created_at: now,
  })

  const updated = await env.DB.prepare(`UPDATE alatpay_collections SET status = 'credited', sandbox_transaction_id = ?,
    ledger_entry_id = ?, credited_at = ?, updated_at = ? WHERE id = ? RETURNING *`)
    .bind(transaction.id, result.entry?.id ?? null, now, now, collection.id).first()

  return { credited: true, duplicate: false, amount: toNaira(amount), collection: updated }
}

export async function syncWallet(env: Env, wallet: any, maxPages = 5): Promise<{ collections: number; credited: number; amount: string; failed: number }> {
  assertAlatPayEnabled(env)
  if (wallet.status !== 'active') throw new AlatPayError('This account is not active yet.', 422, 'ALATPAY_WALLET')
  let collections = 0
  let credited = 0
  let failed = 0
  let amount = 0
  let page = 1
  try {
    do {
      const response = await collectionHistory(env, wallet.static_wallet_id, page, 50)
      const rows = response.staticAccountTransactionResponses ?? response.data ?? response.staticAccountTransactions ?? []
      for (const row of Array.isArray(rows) ? rows : []) {
        if (!row || !statusSuccessful(row.status ?? null)) continue
        try {
          const result = await creditCollection(env, wallet, row)
          collections++
          if (result.credited) { credited++; amount += toKobo(result.amount) }
        } catch {
          failed++
        }
      }
      const paging = response.pagingData ?? {}
      if (!paging.hasNext) break
      page++
    } while (page <= maxPages)
    await env.DB.prepare('UPDATE alatpay_wallets SET last_synced_at = ?, last_error = NULL, updated_at = ? WHERE id = ?')
      .bind(new Date().toISOString(), new Date().toISOString(), wallet.id).run()
  } catch (error: any) {
    await env.DB.prepare('UPDATE alatpay_wallets SET last_error = ?, updated_at = ? WHERE id = ?')
      .bind(String(error?.message ?? 'sync failed').slice(0, 500), new Date().toISOString(), wallet.id).run()
    throw error
  }
  return { collections, credited, amount: toNaira(amount), failed }
}

export function presentCollection(collection: any): Record<string, unknown> {
  return {
    id: collection.id,
    amount: Number(collection.amount).toFixed(2),
    narration: collection.narration,
    channel: collection.channel,
    status: collection.status,
    paid_at: collection.paid_at,
    credited_at: collection.credited_at,
    is_mock: Boolean(collection.is_mock),
  }
}

export async function presentWallet(env: Env, wallet: any): Promise<Record<string, unknown>> {
  const collections = await env.DB.prepare('SELECT * FROM alatpay_collections WHERE alatpay_wallet_id = ? ORDER BY id DESC LIMIT 10').bind(wallet.id).all()
  const total: any = await env.DB.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM alatpay_collections WHERE alatpay_wallet_id = ? AND credited_at IS NOT NULL").bind(wallet.id).first()
  return {
    id: wallet.id,
    status: wallet.status,
    static_wallet_id: wallet.static_wallet_id,
    account_number: wallet.account_number,
    account_name: wallet.account_name,
    bank_name: wallet.bank_name,
    bank_code: wallet.bank_code,
    wallet_type: wallet.wallet_type,
    last_synced_at: wallet.last_synced_at,
    last_error: wallet.last_error,
    total_collected: Number(total?.total ?? 0).toFixed(2),
    collections: (collections.results ?? []).map(presentCollection),
  }
}

export { presentAccount }
