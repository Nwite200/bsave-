import type { Env } from '../http'

export class LedgerError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message)
  }
}

export async function ledgerFetch(env: Env, path: string, method = 'GET', body?: unknown): Promise<any> {
  const stub = env.LEDGER.get(env.LEDGER.idFromName('NGN'))
  const response = await stub.fetch(new Request(`https://ledger${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }))
  const json = await response.json() as any
  if (!response.ok) throw new LedgerError(json?.error ?? 'ledger_error', response.status)
  return json
}

export async function ensureLedgerAccount(env: Env, id: string, name: string, type: 'asset' | 'liability' | 'income' | 'expense' | 'equity', normal: 'debit' | 'credit', ownerType = 'platform', ownerId = 'platform'): Promise<void> {
  try {
    await ledgerFetch(env, '/accounts', 'POST', {
      id, owner_type: ownerType, owner_id: ownerId, code: id, name, type, normal_balance: normal, currency: 'NGN',
    })
  } catch (error) {
    if (!(error instanceof LedgerError) || error.status !== 400) throw error
  }
}

export async function ledgerBalance(env: Env, accountId: string): Promise<number> {
  const result = await ledgerFetch(env, `/accounts/${encodeURIComponent(accountId)}/balance`)
  return Number(result.balance_kobo)
}

export async function ledgerPost(env: Env, payload: Record<string, unknown>): Promise<any> {
  return ledgerFetch(env, '/post', 'POST', payload)
}

export async function ledgerTransfer(env: Env, payload: Record<string, unknown>): Promise<any> {
  return ledgerFetch(env, '/transfer', 'POST', payload)
}

export async function ledgerReverse(env: Env, payload: Record<string, unknown>): Promise<any> {
  return ledgerFetch(env, '/reverse', 'POST', payload)
}
