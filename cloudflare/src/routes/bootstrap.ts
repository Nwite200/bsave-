import type { Env } from '../http'
import { json } from '../http'
import { ensureLedgerAccount, ledgerPost } from '../banking/ledger'
import { toKobo, toNaira } from '../banking/present'

async function hasOpening(env: Env, accountId: string): Promise<boolean> {
  const row: any = await env.DB.prepare('SELECT account_id FROM ledger_openings WHERE account_id = ?').bind(accountId).first()
  return Boolean(row)
}

async function markOpening(env: Env, accountId: string, reference: string, amountKobo: number): Promise<void> {
  await env.DB.prepare('INSERT OR IGNORE INTO ledger_openings (account_id, reference, amount_kobo, created_at) VALUES (?, ?, ?, ?)')
    .bind(accountId, reference, amountKobo, new Date().toISOString()).run()
}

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
    if (await hasOpening(env, `wallet:${account.customer_id}`)) continue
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
      await markOpening(env, `wallet:${account.customer_id}`, `opening:${account.account_number}`, kobo)
    } catch (error: any) {
      if (!String(error?.message ?? '').includes('duplicate')) throw error
      await markOpening(env, `wallet:${account.customer_id}`, `opening:${account.account_number}`, kobo)
    }
  }

  const goals = await env.DB.prepare('SELECT id, reference, sandbox_balance FROM savings_goals ORDER BY id').all()
  let goalOpenings = 0
  let goalKobo = 0
  for (const goal of goals.results ?? []) {
    await ensureLedgerAccount(env, `savings:${goal.id}`, `Savings goal ${goal.id}`, 'liability', 'credit', 'savings_goal', String(goal.id))
    if (!goal.sandbox_balance || Number(goal.sandbox_balance) <= 0) continue
    if (await hasOpening(env, `savings:${goal.id}`)) continue
    const kobo = toKobo(goal.sandbox_balance)
    try {
      await ledgerPost(env, {
        idempotency_key: `opening:savings:${goal.reference}`,
        reference: `OPEN-SAV-${goal.reference}`,
        type: 'demo_opening',
        description: `Demo opening savings balance for ${goal.reference}`,
        lines: [
          { account_id: 'platform:cash', direction: 'debit', amount_kobo: kobo, memo: 'Demo opening cash' },
          { account_id: `savings:${goal.id}`, direction: 'credit', amount_kobo: kobo, memo: 'Demo opening savings' },
        ],
        metadata: { demo: true, savings_goal_id: goal.id },
      })
      goalOpenings++
      goalKobo += kobo
      await markOpening(env, `savings:${goal.id}`, `opening:savings:${goal.reference}`, kobo)
    } catch (error: any) {
      if (!String(error?.message ?? '').includes('duplicate')) throw error
      await markOpening(env, `savings:${goal.id}`, `opening:savings:${goal.reference}`, kobo)
    }
  }

  return json({
    ok: true,
    accounts: (accounts.results ?? []).length,
    openings,
    total_opening: toNaira(totalKobo),
    savings_goals: (goals.results ?? []).length,
    savings_openings: goalOpenings,
    total_savings_opening: toNaira(goalKobo),
    note: 'Demo opening balances are marked demo_opening and must not be presented as real deposits.',
  }, 200, request)
}


export async function repairOpenings(env: Env, request: Request): Promise<Response> {
  const token = request.headers.get('x-staging-token')
  if (!env.STAGING_TOKEN || token !== env.STAGING_TOKEN) return json({ error: 'unauthorized' }, 401, request)
  await ensureLedgerAccount(env, 'platform:cash', 'Sandbox cash settlement', 'asset', 'debit')

  const accounts = await env.DB.prepare('SELECT customer_id, account_number, available_balance FROM sandbox_accounts ORDER BY customer_id').all()
  let correctedAccounts = 0
  let correctedAccountKobo = 0
  for (const account of accounts.results ?? []) {
    const accountId = `wallet:${account.customer_id}`
    if (Number(account.customer_id) === 1) {
      await markOpening(env, accountId, 'opening:SBX00000001', 228850500)
      continue
    }
    if (await hasOpening(env, accountId)) continue
    const kobo = Number(account.available_balance) <= 0 ? 0 : toKobo(account.available_balance)
    if (kobo > 0) {
      try {
        await ledgerPost(env, {
          idempotency_key: `opening:correction:${account.account_number}`,
          reference: `OPEN-FIX-${account.account_number}`,
          type: 'demo_opening_correction',
          description: `Remove duplicate demo opening for ${account.account_number}`,
          lines: [
            { account_id: accountId, direction: 'debit', amount_kobo: kobo, memo: 'Reverse duplicate demo opening' },
            { account_id: 'platform:cash', direction: 'credit', amount_kobo: kobo, memo: 'Reverse duplicate demo cash' },
          ],
          metadata: { demo: true, account_number: account.account_number },
        })
        correctedAccounts++
        correctedAccountKobo += kobo
      } catch (error: any) {
        if (!String(error?.message ?? '').includes('duplicate')) throw error
      }
    }
    await markOpening(env, accountId, `opening-correction:${account.account_number}`, 0)
  }

  const goals = await env.DB.prepare('SELECT id, reference, sandbox_balance FROM savings_goals ORDER BY id').all()
  let correctedGoals = 0
  let correctedGoalKobo = 0
  for (const goal of goals.results ?? []) {
    const accountId = `savings:${goal.id}`
    if (await hasOpening(env, accountId)) continue
    const isDemo = String(goal.reference).startsWith('BSG-DEMO-')
    const kobo = Number(goal.sandbox_balance) <= 0 ? 0 : toKobo(goal.sandbox_balance)
    if (!isDemo && kobo > 0) {
      try {
        await ledgerPost(env, {
          idempotency_key: `opening:correction:savings:${goal.id}`,
          reference: `OPEN-FIX-SAV-${goal.reference}`,
          type: 'demo_opening_correction',
          description: `Remove duplicate savings opening for ${goal.reference}`,
          lines: [
            { account_id: accountId, direction: 'debit', amount_kobo: kobo, memo: 'Reverse duplicate savings opening' },
            { account_id: 'platform:cash', direction: 'credit', amount_kobo: kobo, memo: 'Reverse duplicate demo cash' },
          ],
          metadata: { demo: true, savings_goal_id: goal.id },
        })
        correctedGoals++
        correctedGoalKobo += kobo
      } catch (error: any) {
        if (!String(error?.message ?? '').includes('duplicate')) throw error
      }
    }
    await markOpening(env, accountId, isDemo ? `opening:savings:${goal.reference}` : `opening-correction:savings:${goal.id}`, isDemo ? kobo : 0)
  }

  return json({
    ok: true,
    corrected_accounts: correctedAccounts,
    corrected_account_kobo: correctedAccountKobo,
    corrected_goals: correctedGoals,
    corrected_goal_kobo: correctedGoalKobo,
    staged: true,
  }, 200, request)
}
