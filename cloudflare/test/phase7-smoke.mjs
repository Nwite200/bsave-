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

async function call(path, { method = 'GET', body, jar, csrf, token = false } = {}) {
  const headers = { origin }
  if (jar) headers.cookie = jar.header()
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (csrf) headers['x-xsrf-token'] = csrf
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
const customer = new Jar()
let token = await csrf(customer)
const registered = await call('/api/auth/register', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    first_name: 'Phase', last_name: 'Seven', email: `phase7-smoke-${suffix}@example.ng`, phone: `081${suffix.slice(-8)}`,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026', terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
const customerId = registered.body.user.customer.id

token = customer.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/banking/pin', {
  method: 'POST', jar: customer, csrf: token,
  body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
})).status, 200)

const bvn = `7${suffix.slice(-10)}`
token = customer.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/kyc/identity', {
  method: 'POST', jar: customer, csrf: token,
  body: { bvn, declare_accurate: true, consent_verification: true },
})).status, 202)
assert.equal((await call(`/api/staging/customers/${customerId}/kyc/verify`, { method: 'POST', token: true })).status, 200)

token = customer.get('XSRF-TOKEN')
const funding = await call('/api/customer/banking/deposit', {
  method: 'POST', jar: customer, csrf: token, body: { amount: 200000, idempotency_key: `phase7-fund-${suffix}` },
})
assert.equal(funding.status, 201, JSON.stringify(funding.body))

// 1. Bills
const catalog = await call('/api/customer/bills/catalog', { jar: customer })
assert.equal(catalog.status, 200)
assert.ok(catalog.body.data.length >= 5)
assert.ok(catalog.body.meta.sandbox)
const airtime = catalog.body.data.flatMap((category) => category.providers).find((provider) => provider.code === 'mtn-airtime')
assert.ok(airtime)

token = customer.get('XSRF-TOKEN')
const validated = await call('/api/customer/bills/validate', {
  method: 'POST', jar: customer, csrf: token,
  body: { provider_code: 'mtn-airtime', identifier: '08031234567' },
})
assert.equal(validated.status, 200, JSON.stringify(validated.body))
assert.equal(validated.body.data.verified, true)
assert.ok(validated.body.data.account_name)

const airtimeKey = `phase7-airtime-${suffix}`
const paidAirtime = await call('/api/customer/bills/pay', {
  method: 'POST', jar: customer, csrf: token,
  body: { provider_code: 'mtn-airtime', identifier: '08031234567', amount: 1000, idempotency_key: airtimeKey, transaction_pin: '2580' },
})
assert.equal(paidAirtime.status, 201, JSON.stringify(paidAirtime.body))
assert.equal(paidAirtime.body.data.payment.amount, '1000.00')
assert.equal(paidAirtime.body.data.transaction.balance_after, '199000.00')
const duplicateAirtime = await call('/api/customer/bills/pay', {
  method: 'POST', jar: customer, csrf: token,
  body: { provider_code: 'mtn-airtime', identifier: '08031234567', amount: 1000, idempotency_key: airtimeKey, transaction_pin: '2580' },
})
assert.equal(duplicateAirtime.status, 200)

token = customer.get('XSRF-TOKEN')
const paidData = await call('/api/customer/bills/pay', {
  method: 'POST', jar: customer, csrf: token,
  body: { provider_code: 'mtn-data', identifier: '08031234567', plan_code: 'mtn-1gb', idempotency_key: `phase7-data-${suffix}`, transaction_pin: '2580' },
})
assert.equal(paidData.status, 201, JSON.stringify(paidData.body))
assert.equal(paidData.body.data.payment.plan_name, '1GB')

token = customer.get('XSRF-TOKEN')
const paidPower = await call('/api/customer/bills/pay', {
  method: 'POST', jar: customer, csrf: token,
  body: { provider_code: 'ikeja-electric', identifier: '12345678901', meter_type: 'prepaid', amount: 5000, idempotency_key: `phase7-power-${suffix}`, transaction_pin: '2580' },
})
assert.equal(paidPower.status, 201, JSON.stringify(paidPower.body))
assert.ok(paidPower.body.data.payment.token)
assert.ok(paidPower.body.data.payment.units)

const billHistory = await call('/api/customer/bills/payments', { jar: customer })
assert.equal(billHistory.status, 200)
assert.equal(billHistory.body.data.length, 3)
const receipt = await call(`/api/customer/bills/payments/${paidPower.body.data.payment.id}`, { jar: customer })
assert.equal(receipt.status, 200)
assert.equal(receipt.body.data.reference, paidPower.body.data.payment.reference)

// 2. Virtual cards
const createdCard = await call('/api/customer/cards', {
  method: 'POST', jar: customer, csrf: token,
  body: { name_on_card: 'Phase Seven', brand: 'visa', design: 'emerald', spend_limit: 50000 },
})
assert.equal(createdCard.status, 201, JSON.stringify(createdCard.body))
assert.match(createdCard.body.data.last4, /^\d{4}$/)
assert.equal(JSON.stringify(createdCard.body).includes('"pan"'), false)
assert.equal(JSON.stringify(createdCard.body).includes('"cvv"'), false)
const cardId = createdCard.body.data.id
const details = await call(`/api/customer/cards/${cardId}/details`, {
  method: 'POST', jar: customer, csrf: token, body: { transaction_pin: '2580' },
})
assert.equal(details.status, 200, JSON.stringify(details.body))
assert.match(details.body.data.number.replace(/\s/g, ''), /^4\d{15}$/)
assert.match(details.body.data.cvv, /^\d{3}$/)
const frozen = await call(`/api/customer/cards/${cardId}`, {
  method: 'PATCH', jar: customer, csrf: token, body: { status: 'frozen' },
})
assert.equal(frozen.status, 200)
assert.equal(frozen.body.data.status, 'frozen')
const terminated = await call(`/api/customer/cards/${cardId}`, {
  method: 'DELETE', jar: customer, csrf: token, body: { transaction_pin: '2580' },
})
assert.equal(terminated.status, 200)
assert.equal(terminated.body.data.status, 'terminated')
const cards = await call('/api/customer/cards', { jar: customer })
assert.equal(cards.status, 200)
assert.equal(cards.body.data.length, 1)

// 3. VIP investment
const vipBefore = await call('/api/customer/vip-investments', { jar: customer })
assert.equal(vipBefore.status, 200)
assert.equal(vipBefore.body.data.length, 0)
token = customer.get('XSRF-TOKEN')
const vipKey = `phase7-vip-${suffix}`
const vip = await call('/api/customer/vip-investments', {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 50000, idempotency_key: vipKey, transaction_pin: '2580' },
})
assert.equal(vip.status, 201, JSON.stringify(vip.body))
assert.equal(vip.body.data.principal, '50000.00')
assert.equal(vip.body.data.monthly_payout, '1250.00')
assert.equal(vip.body.data.total_return, '15000.00')
assert.equal(vip.body.data.status, 'active')
const duplicateVip = await call('/api/customer/vip-investments', {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 50000, idempotency_key: vipKey, transaction_pin: '2580' },
})
assert.equal(duplicateVip.status, 200)
const vipList = await call('/api/customer/vip-investments', { jar: customer })
assert.equal(vipList.status, 200)
assert.equal(vipList.body.data.length, 1)
assert.equal(vipList.body.summary.active_principal, '50000.00')
const vipShow = await call(`/api/customer/vip-investments/${vip.body.data.id}`, { jar: customer })
assert.equal(vipShow.status, 200)
assert.equal(vipShow.body.data.reference, vip.body.data.reference)

// 4. Ajo group
token = customer.get('XSRF-TOKEN')
const ajo = await call('/api/customer/ajo-groups', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    name: 'Phase Seven Ajo', contribution_amount: 5000, frequency: 'monthly', member_limit: 5,
    start_date: '2027-01-15', members: [{ name: 'Member One', phone: '08030000001', email: 'member1@example.ng' }],
  },
})
assert.equal(ajo.status, 201, JSON.stringify(ajo.body))
assert.equal(ajo.body.data.status, 'pending_approval')
assert.equal(ajo.body.data.members.length, 2)
assert.equal(ajo.body.data.members[0].is_creator, true)
const ajoList = await call('/api/customer/ajo-groups', { jar: customer })
assert.equal(ajoList.status, 200)
assert.equal(ajoList.body.data.length, 1)

// 5. Daily savings summary
const daily = await call('/api/customer/daily-savings', { jar: customer })
assert.equal(daily.status, 200, JSON.stringify(daily.body))
assert.match(daily.body.data.account.account_number, /^DSA\d{8}$/)
assert.equal(daily.body.data.collected_total, '0.00')
assert.equal(daily.body.data.history.length, 0)

const dashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(dashboard.status, 200)
assert.equal(dashboard.body.data.account.available_balance, '143000.00')

const trial = await call('/api/ledger/trial-balance', { token: true })
assert.equal(trial.status, 200)
assert.equal(trial.body.balanced, true)

console.log(JSON.stringify({
  ok: true,
  customer: { id: customerId, account: registered.body.user.customer.reference },
  bills: { catalog_categories: catalog.body.data.length, payments: billHistory.body.data.length, token: Boolean(paidPower.body.data.payment.token), duplicate_blocked: true },
  cards: { reference: createdCard.body.data.reference, last4: createdCard.body.data.last4, status: terminated.body.data.status },
  vip: { reference: vip.body.data.reference, monthly: vip.body.data.monthly_payout, duplicate_blocked: true },
  ajo: { reference: ajo.body.data.reference, members: ajo.body.data.members.length, status: ajo.body.data.status },
  daily_savings: daily.body.data.account.account_number,
  wallet: dashboard.body.data.account.available_balance,
  trial_balanced: trial.body.balanced,
}, null, 2))
