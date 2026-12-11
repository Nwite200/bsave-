import type { Env } from '../http'
import { json } from '../http'
import { ensureLedgerAccount, ledgerPost } from '../banking/ledger'
import { toKobo, toNaira } from '../banking/present'

export async function bootstrapLedger(env: Env, request: Request): Promise<Response> {
  const token = request.headers.get('x-staging-token')
  if (!env.STAGING_TOKEN || token !== env.STAGING_TOKEN) return json({ error: 'unauthorized' }, 401, request)

  await ensureLedgerAccount(env, 'platform:cash', 'Sandbox cash settlement', 'asset', 'debit')
  await ensureLedgerAccount(env, 'platform:fees', 'Sandbox fee income', 'income', 'credit')
  await ensureLedgerAccount(env, 'platform:clearing', 'Sandbox payout clearing', 'liability', 'credit')

  const accounts = await env.DB.prepare(
    'SELECT customer_id, account_number, account_name, available_balance FROM sandbox_accounts ORDER BY customer_id',
  ).all()

  let openings = 0
  let totalKobo = 0
  for (const account of accounts.results ?? []) {
    await ensureLedgerAccount(
      env, `wallet:${account.customer_id}`, `Wallet ${account.customer_id}`, 'liability', 'credit', 'customer', String(account.customer_id),
    )
    if (!account.available_balance || Number(account.available_balance) <= 0) continue
    const kobo = toKobo(account.available_balance)
    try {
      await ledgerPost(env, {
        idempotency_key: `opening:${account.account_number}`,
        reference: `OPEN-${account.account_number}`,
        type: 'demo_opening',
        description: `Demo opening balance for ${account.account_number}`,
        lines: [
          { account_id: 'platform:cash', direction: 'debit', amount_kobo: kobo, memo: 'Demo opening cash' },
          { account_id: `wallet:${account.customer_id}`, direction: 'credit', amount_kobo: kobo, memo: 'Demo opening wallet' },
        ],
        metadata: { demo: true, account_number: account.account_number },
      })
      openings++
      totalKobo += kobo
    } catch (error: any) {
      if (!String(error?.message ?? '').includes('duplicate')) throw error
    }
  }

  return json({
    ok: true,
    accounts: (accounts.results ?? []).length,
    openings,
    total_opening: toNaira(totalKobo),
    note: 'Demo opening balances are marked demo_opening and must not be presented as real deposits.',
  }, 200, request)
}
