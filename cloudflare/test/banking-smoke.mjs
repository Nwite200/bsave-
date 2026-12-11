import assert from 'node:assert/strict'

const base = process.env.STAGING_BASE_URL ?? 'https://bsave-cloudflare-staging.easterntechexpo.workers.dev'
const origin = process.env.STAGING_ORIGIN ?? 'http://localhost:5175'
const stagingToken = process.env.STAGING_TOKEN ?? ''

class Jar {
  cookies = new Map()
  absorb(headers) {
    for (const value of headers.getSetCookie?.() ?? []) {
      const [pair, ...attributes] = value.split(';')
      const index = pair.indexOf('=')
      if (index < 0) continue
      const name = pair.slice(0, index).trim()
      const cookieValue = decodeURIComponent(pair.slice(index + 1).trim())
      if (attributes.some((attribute) => /max-age=0/i.test(attribute))) this.cookies.delete(name)
      else this.cookies.set(name, cookieValue)
    }
  }
  header() { return Array.from(this.cookies.entries()).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ') }
  get(name) { return this.cookies.get(name) ?? '' }
}

async function call(path, { method = 'GET', body, jar, csrf, noCsrf = false, token = false } = {}) {
  const headers = { origin }
  if (jar) headers.cookie = jar.header()
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (csrf && !noCsrf) headers['x-xsrf-token'] = csrf
  if (token) headers['x-staging-token'] = stagingToken
  const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  jar?.absorb(response.headers)
  const text = await response.text()
  let json
  try { json = JSON.parse(text) } catch { json = { raw: text } }
  return { status: response.status, body: json }
}

async function csrf(jar) {
  const response = await call('/sanctum/csrf-cookie', { jar })
  assert.equal(response.status, 204)
  return jar.get('XSRF-TOKEN')
}

const suffix = `${Date.now()}`
const email = `banking-smoke-${suffix}@example.ng`
const phone = `081${suffix.slice(-8)}`
const jar = new Jar()
let token = await csrf(jar)
const registered = await call('/api/auth/register', {
  method: 'POST', jar, csrf: token,
  body: {
    first_name: 'Banking', last_name: 'Smoke', email, phone,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026', terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
const accountNumber = registered.body.user.customer.reference
assert.ok(accountNumber.startsWith('BSC-'))

token = jar.get('XSRF-TOKEN')
const pin = await call('/api/customer/banking/pin', {
  method: 'POST', jar, csrf: token,
  body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
})
assert.equal(pin.status, 200, JSON.stringify(pin.body))

const dashboard = await call('/api/customer/banking', { jar })
assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body))
assert.equal(dashboard.body.data.account.account_number.startsWith('SBX'), true)

const depositKey = `dep-${suffix}`
const deposit = await call('/api/customer/banking/deposit', {
  method: 'POST', jar, csrf: token,
  body: { amount: 100000, idempotency_key: depositKey, narration: 'Banking smoke deposit' },
})
assert.equal(deposit.status, 201, JSON.stringify(deposit.body))
assert.equal(deposit.body.data.account.available_balance, '100000.00')
const duplicate = await call('/api/customer/banking/deposit', {
  method: 'POST', jar, csrf: token,
  body: { amount: 100000, idempotency_key: depositKey, narration: 'Banking smoke deposit' },
})
assert.equal(duplicate.status, 200)
const afterDuplicate = await call('/api/customer/banking', { jar })
assert.equal(afterDuplicate.body.data.account.available_balance, '100000.00')

const transfer = await call('/api/customer/banking/transfer', {
  method: 'POST', jar, csrf: token,
  body: { account_number: 'SBX00000002', amount: 20000, idempotency_key: `tr-${suffix}`, narration: 'Smoke transfer', transaction_pin: '2580' },
})
assert.equal(transfer.status, 201, JSON.stringify(transfer.body))
assert.equal(transfer.body.data.account.available_balance, '80000.00')

const wrongPin = await call('/api/customer/banking/transfer', {
  method: 'POST', jar, csrf: token,
  body: { account_number: 'SBX00000002', amount: 1000, idempotency_key: `tr-bad-${suffix}`, narration: 'Bad PIN', transaction_pin: '0001' },
})
assert.equal(wrongPin.status, 422)

const withdraw = await call('/api/customer/banking/withdraw', {
  method: 'POST', jar, csrf: token,
  body: { amount: 5000, destination: 'Smoke ATM', idempotency_key: `wd-${suffix}`, narration: 'Smoke withdrawal', transaction_pin: '2580' },
})
assert.equal(withdraw.status, 201, JSON.stringify(withdraw.body))
assert.equal(withdraw.body.data.account.available_balance, '75000.00')

const insufficient = await call('/api/customer/banking/withdraw', {
  method: 'POST', jar, csrf: token,
  body: { amount: 100000, destination: 'Smoke ATM', idempotency_key: `wd-bad-${suffix}`, narration: 'Too much', transaction_pin: '2580' },
})
assert.equal(insufficient.status, 422)

const transactions = await call('/api/customer/banking/transactions?per_page=20', { jar })
assert.equal(transactions.status, 200)
assert.equal(transactions.body.meta.total, 3)
assert.equal(transactions.body.totals.money_in, '100000.00')
assert.equal(transactions.body.totals.money_out, '25000.00')

const statement = await call('/api/customer/banking/statement', { jar })
assert.equal(statement.status, 200)
assert.equal(statement.body.data.closing_balance, '75000.00')
assert.equal(statement.body.data.total_credits, '100000.00')
assert.equal(statement.body.data.total_debits, '25000.00')

let trial = null
if (stagingToken) {
  trial = await call('/api/ledger/trial-balance', { token: true })
  assert.equal(trial.status, 200)
  assert.equal(trial.body.balanced, true)
}

console.log(JSON.stringify({
  ok: true,
  account: dashboard.body.data.account.account_number,
  deposit: deposit.body.data.transaction.reference,
  duplicate_deposit: duplicate.body.message,
  transfer: transfer.body.data.transaction.reference,
  withdrawal: withdraw.body.data.transaction.reference,
  wrong_pin: wrongPin.status,
  insufficient: insufficient.status,
  transactions: transactions.body.meta.total,
  statement: {
    opening: statement.body.data.opening_balance,
    closing: statement.body.data.closing_balance,
    credits: statement.body.data.total_credits,
    debits: statement.body.data.total_debits,
  },
  trial_balanced: trial?.body.balanced ?? null,
}, null, 2))
