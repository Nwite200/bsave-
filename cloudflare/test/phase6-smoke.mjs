import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

const base = process.env.STAGING_BASE_URL ?? 'https://bsave-cloudflare-staging.easterntechexpo.workers.dev'
const origin = process.env.STAGING_ORIGIN ?? 'http://localhost:5175'
const stagingToken = process.env.STAGING_TOKEN ?? ''
const webhookSecret = process.env.ALATPAY_WEBHOOK_SECRET ?? ''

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

async function call(path, { method = 'GET', body, jar, csrf, token = false, headers = {} } = {}) {
  const merged = { origin, ...headers }
  if (jar) merged.cookie = jar.header()
  if (body !== undefined) merged['content-type'] = 'application/json'
  if (csrf) merged['x-xsrf-token'] = csrf
  if (token) merged['x-staging-token'] = stagingToken
  const response = await fetch(`${base}${path}`, { method, headers: merged, body: body === undefined ? undefined : JSON.stringify(body) })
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
const email = `phase6-smoke-${suffix}@example.ng`
const bvn = `8${suffix.slice(-10)}`
const customer = new Jar()
let token = await csrf(customer)
const registered = await call('/api/auth/register', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    first_name: 'Phase', last_name: 'Six', email, phone: `070${suffix.slice(-8)}`,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026', terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
const customerId = registered.body.user.customer.id

token = customer.get('XSRF-TOKEN')
const pin = await call('/api/customer/banking/pin', {
  method: 'POST', jar: customer, csrf: token,
  body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
})
assert.equal(pin.status, 200, JSON.stringify(pin.body))

token = customer.get('XSRF-TOKEN')
const kyc = await call('/api/customer/kyc/identity', {
  method: 'POST', jar: customer, csrf: token,
  body: { bvn, declare_accurate: true, consent_verification: true },
})
assert.equal(kyc.status, 202, JSON.stringify(kyc.body))
const verified = await call(`/api/staging/customers/${customerId}/kyc/verify`, { method: 'POST', token: true })
assert.equal(verified.status, 200, JSON.stringify(verified.body))

// 1. ALATPay overview and wallet creation
const overview = await call('/api/customer/alatpay', { jar: customer })
assert.equal(overview.status, 200, JSON.stringify(overview.body))
assert.equal(overview.body.data.enabled, true)
assert.equal(overview.body.data.mode, 'mock')
assert.equal(overview.body.data.setup.can_create, true)
assert.equal(overview.body.data.wallet, null)

token = customer.get('XSRF-TOKEN')
const wrongBvn = await call('/api/customer/alatpay/wallet', {
  method: 'POST', jar: customer, csrf: token,
  body: { bvn: `4${suffix.slice(-10)}`, consent: true, email },
})
assert.equal(wrongBvn.status, 422)
const missingConsent = await call('/api/customer/alatpay/wallet', {
  method: 'POST', jar: customer, csrf: token,
  body: { bvn, email },
})
assert.equal(missingConsent.status, 422)
const wallet = await call('/api/customer/alatpay/wallet', {
  method: 'POST', jar: customer, csrf: token,
  body: { bvn, consent: true, email },
})
assert.equal(wallet.status, 201, JSON.stringify(wallet.body))
assert.equal(wallet.body.data.status, 'otp_pending')
assert.equal(wallet.body.data.account_number, null)
assert.equal(JSON.stringify(wallet.body).includes(bvn), false)

const activated = await call('/api/customer/alatpay/wallet/verify', {
  method: 'POST', jar: customer, csrf: token, body: { otp: '123456' },
})
assert.equal(activated.status, 200, JSON.stringify(activated.body))
assert.equal(activated.body.data.status, 'active')
assert.match(activated.body.data.account_number, /^035\d{8}$/)

// 2. Simulated ALATPay collection credits the ledger once
const providerId = `SIM-${suffix}`
const collection = await call('/api/staging/alatpay/collections', {
  method: 'POST', token: true,
  body: { customer_id: customerId, amount: 25000, provider_transaction_id: providerId, narration: 'Phase 6 simulated transfer' },
})
assert.equal(collection.status, 201, JSON.stringify(collection.body))
assert.equal(collection.body.credited, true)
assert.equal(collection.body.amount, '25000.00')

const duplicateCollection = await call('/api/staging/alatpay/collections', {
  method: 'POST', token: true,
  body: { customer_id: customerId, amount: 25000, provider_transaction_id: providerId, narration: 'Phase 6 simulated transfer' },
})
assert.equal(duplicateCollection.status, 200, JSON.stringify(duplicateCollection.body))
assert.equal(duplicateCollection.body.credited, false)
assert.equal(duplicateCollection.body.duplicate, true)

const dashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(dashboard.status, 200)
assert.equal(dashboard.body.data.account.available_balance, '25000.00')

const collections = await call('/api/customer/alatpay/collections', { jar: customer })
assert.equal(collections.status, 200)
assert.equal(collections.body.meta.total, 1)
assert.equal(collections.body.data[0].amount, '25000.00')
assert.equal(collections.body.data[0].is_mock, true)

// 3. Webhook signature enforcement and idempotent processing
const invalidWebhook = await call('/api/webhooks/alatpay', {
  method: 'POST', headers: { 'x-signature': 'invalid' },
  body: { event: 'collection', staticWalletId: activated.body.data.static_wallet_id, amount: 1 },
})
assert.equal(invalidWebhook.status, 401)

assert.ok(webhookSecret, 'ALATPAY_WEBHOOK_SECRET is required for the Phase 6 smoke test')
const raw = JSON.stringify({ event: 'collection.completed', staticWalletId: activated.body.data.static_wallet_id })
const signature = createHmac('sha256', webhookSecret).update(raw).digest('base64')
const webhook = await fetch(`${base}/api/webhooks/alatpay`, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': signature }, body: raw,
})
assert.equal(webhook.status, 200, await webhook.text())

// 4. Payouts stay gated until Wema is verified
const payoutConfig = await call('/api/customer/payouts/config', { jar: customer })
assert.equal(payoutConfig.status, 200)
assert.equal(payoutConfig.body.data.enabled, false)
assert.equal(payoutConfig.body.data.mode, 'disabled')
assert.equal(payoutConfig.body.data.verified, false)
assert.equal(payoutConfig.body.data.live_calls, false)
const payoutBanks = await call('/api/customer/payouts/banks', { jar: customer })
assert.equal(payoutBanks.status, 200)
assert.deepEqual(payoutBanks.body.data, [])
token = customer.get('XSRF-TOKEN')
const enquiry = await call('/api/customer/payouts/name-enquiry', {
  method: 'POST', jar: customer, csrf: token,
  body: { bank_code: '035', account_number: '0123456789' },
})
assert.equal(enquiry.status, 423)
const payout = await call('/api/customer/payouts', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    amount: 5000, bank_code: '035', bank_name: 'Wema Bank', account_number: '0123456789',
    account_name: 'Phase Six', idempotency_key: `phase6-payout-${suffix}`, transaction_pin: '2580',
  },
})
assert.equal(payout.status, 423, JSON.stringify(payout.body))
assert.ok(String(payout.body.message).toLowerCase().includes('not verified') || String(payout.body.message).toLowerCase().includes('not enabled'))

const trial = await call('/api/ledger/trial-balance', { token: true })
assert.equal(trial.status, 200)
assert.equal(trial.body.balanced, true)

console.log(JSON.stringify({
  ok: true,
  customer: { id: customerId, account: registered.body.user.customer.reference },
  alatpay: {
    mode: overview.body.data.mode,
    account_number: activated.body.data.account_number,
    collected: collection.body.amount,
    duplicate_blocked: duplicateCollection.body.duplicate,
    webhook_signature_enforced: true,
  },
  payouts: {
    enabled: payoutConfig.body.data.enabled,
    mode: payoutConfig.body.data.mode,
    verified: payoutConfig.body.data.verified,
    create_status: payout.status,
    gated: true,
  },
  wallet: dashboard.body.data.account.available_balance,
  trial_balanced: trial.body.balanced,
}, null, 2))
