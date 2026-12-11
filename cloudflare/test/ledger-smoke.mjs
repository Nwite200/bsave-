import assert from 'node:assert/strict'

const base = process.env.STAGING_BASE_URL ?? 'https://bsave-cloudflare-staging.easterntechexpo.workers.dev'
const token = process.env.STAGING_TOKEN
if (!token) {
  console.error('STAGING_TOKEN is required')
  process.exit(1)
}

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
const accounts = {
  cash: `cash-${suffix}`,
  wallet: `wallet-${suffix}`,
  clearing: `clearing-${suffix}`,
  fee: `fee-${suffix}`,
  expense: `expense-${suffix}`,
}

async function call(path, body, method = body ? 'POST' : 'GET') {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-staging-token': token },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let json
  try { json = JSON.parse(text) } catch { json = { raw: text } }
  return { status: response.status, body: json }
}

async function account(id, type, normal, name) {
  const response = await call('/api/ledger/accounts', {
    id, owner_type: 'test', owner_id: suffix, code: id, name, type, normal_balance: normal,
  })
  assert.equal(response.status, 200, JSON.stringify(response.body))
}

await account(accounts.cash, 'asset', 'debit', 'Test cash')
await account(accounts.wallet, 'liability', 'credit', 'Test wallet')
await account(accounts.clearing, 'liability', 'credit', 'Test clearing')
await account(accounts.fee, 'income', 'credit', 'Test fee income')
await account(accounts.expense, 'expense', 'debit', 'Test expense')

const deposit = await call('/api/ledger/post', {
  idempotency_key: `dep-${suffix}`,
  reference: `DEP-${suffix}`,
  type: 'deposit',
  description: 'Test deposit',
  lines: [
    { account_id: accounts.cash, direction: 'debit', amount_kobo: 100000 },
    { account_id: accounts.wallet, direction: 'credit', amount_kobo: 100000 },
  ],
})
assert.equal(deposit.status, 200, JSON.stringify(deposit.body))

const duplicate = await call('/api/ledger/post', {
  idempotency_key: `dep-${suffix}`,
  reference: `DEP-DUP-${suffix}`,
  type: 'deposit',
  description: 'Duplicate',
  lines: [
    { account_id: accounts.cash, direction: 'debit', amount_kobo: 100000 },
    { account_id: accounts.wallet, direction: 'credit', amount_kobo: 100000 },
  ],
})
assert.equal(duplicate.status, 200)
assert.equal(duplicate.body.duplicate, true)

const walletAfterDeposit = await call(`/api/ledger/accounts/${accounts.wallet}/balance`)
assert.equal(walletAfterDeposit.body.balance_kobo, 100000)

const transfer = await call('/api/ledger/transfer', {
  idempotency_key: `tr-${suffix}`,
  reference: `TR-${suffix}`,
  from_account_id: accounts.wallet,
  to_account_id: accounts.clearing,
  amount_kobo: 30000,
  description: 'Reserve withdrawal',
})
assert.equal(transfer.status, 200, JSON.stringify(transfer.body))

const insufficient = await call('/api/ledger/transfer', {
  idempotency_key: `tr-bad-${suffix}`,
  reference: `TR-BAD-${suffix}`,
  from_account_id: accounts.wallet,
  to_account_id: accounts.clearing,
  amount_kobo: 80000,
  description: 'Must fail',
})
assert.equal(insufficient.status, 400)
assert.equal(insufficient.body.error, 'insufficient_funds')

const reversal = await call('/api/ledger/reverse', {
  entry_id: transfer.body.entry.id,
  idempotency_key: `rev-${suffix}`,
  description: 'Reverse reserve',
})
assert.equal(reversal.status, 200, JSON.stringify(reversal.body))

const walletAfterReverse = await call(`/api/ledger/accounts/${accounts.wallet}/balance`)
assert.equal(walletAfterReverse.body.balance_kobo, 100000)

const concurrent = await Promise.all([1, 2].map((i) => call('/api/ledger/transfer', {
  idempotency_key: `conc-${suffix}-${i}`,
  reference: `CONC-${suffix}-${i}`,
  from_account_id: accounts.wallet,
  to_account_id: accounts.clearing,
  amount_kobo: 60000,
  description: `Concurrent ${i}`,
})))
const successes = concurrent.filter((result) => result.status === 200)
const failures = concurrent.filter((result) => result.status === 400)
assert.equal(successes.length, 1, JSON.stringify(concurrent))
assert.equal(failures.length, 1, JSON.stringify(concurrent))
assert.equal(failures[0].body.error, 'insufficient_funds')

const walletFinal = await call(`/api/ledger/accounts/${accounts.wallet}/balance`)
assert.equal(walletFinal.body.balance_kobo, 40000)

const trial = await call('/api/ledger/trial-balance')
assert.equal(trial.body.balanced, true)
assert.equal(trial.body.total_debit_kobo, trial.body.total_credit_kobo)

console.log(JSON.stringify({
  ok: true,
  accounts,
  deposit: deposit.body.entry.reference,
  duplicate: duplicate.body.duplicate,
  transfer: transfer.body.entry.reference,
  reversal: reversal.body.entry.reference,
  concurrent: concurrent.map((result) => ({ status: result.status, error: result.body.error ?? null })),
  wallet_final_kobo: walletFinal.body.balance_kobo,
  trial_balanced: trial.body.balanced,
  total_debit_kobo: trial.body.total_debit_kobo,
}, null, 2))
