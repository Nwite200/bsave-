import assert from 'node:assert/strict'

const base = process.env.STAGING_BASE_URL ?? 'https://bsave-cloudflare-staging.easterntechexpo.workers.dev'
const origin = process.env.STAGING_ORIGIN ?? 'http://localhost:5175'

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

async function call(path, { method = 'GET', body, jar, csrf } = {}) {
  const headers = { origin }
  if (jar) headers.cookie = jar.header()
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (csrf) headers['x-xsrf-token'] = csrf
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

async function login(email, password) {
  const jar = new Jar()
  const token = await csrf(jar)
  const result = await call('/api/auth/staff/login', { method: 'POST', jar, csrf: token, body: { email, password } })
  assert.equal(result.status, 200, JSON.stringify(result.body))
  return jar
}

const admin = await login('admin@budgets.ng', 'BudgetS!Admin2026')
const credit = await login('credit@budgets.ng', 'BudgetS!Credit2026')

const suffix = `${Date.now()}`
const customer = new Jar()
let token = await csrf(customer)
const registered = await call('/api/auth/register', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    first_name: 'Finance', last_name: 'Smoke', email: `finance-smoke-${suffix}@example.ng`, phone: `080${suffix.slice(-8)}`,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026', terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
const customerId = registered.body.user.customer.id

token = customer.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/banking/pin', {
  method: 'POST', jar: customer, csrf: token, body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
})).status, 200)

const bvn = `5${suffix.slice(-10)}`
token = customer.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/kyc/identity', {
  method: 'POST', jar: customer, csrf: token, body: { bvn, declare_accurate: true, consent_verification: true },
})).status, 202)
let staffToken = admin.get('XSRF-TOKEN')
const verified = await call(`/api/admin/kyc/${customerId}/verify`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { notes: 'Finance smoke KYC' },
})
assert.equal(verified.status, 200, JSON.stringify(verified.body))

token = customer.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/banking/deposit', {
  method: 'POST', jar: customer, csrf: token, body: { amount: 200000, idempotency_key: `finance-fund-${suffix}` },
})).status, 201)

token = customer.get('XSRF-TOKEN')
const application = await call('/api/customer/applications', {
  method: 'POST', jar: customer, csrf: token,
  body: { loan_product_id: 1, principal: 100000, duration_months: 6, purpose: 'Finance smoke loan' },
})
assert.equal(application.status, 201, JSON.stringify(application.body))
let creditToken = credit.get('XSRF-TOKEN')
const approved = await call(`/api/admin/applications/${application.body.data.id}/approve`, {
  method: 'POST', jar: credit, csrf: creditToken, body: { notes: 'Finance smoke approval' },
})
assert.equal(approved.status, 200, JSON.stringify(approved.body))
token = customer.get('XSRF-TOKEN')
const accepted = await call(`/api/customer/applications/${application.body.data.id}/accept`, { method: 'POST', jar: customer, csrf: token })
assert.equal(accepted.status, 200, JSON.stringify(accepted.body))
const loanId = accepted.body.data.id
staffToken = admin.get('XSRF-TOKEN')
const disbursed = await call(`/api/admin/loans/${loanId}/disburse`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { disbursement_reference: `FIN-${suffix}`, confirm: true },
})
assert.equal(disbursed.status, 200, JSON.stringify(disbursed.body))

let dashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(dashboard.body.data.account.available_balance, '290000.00')

// Partial repayment, then admin reversal
token = customer.get('XSRF-TOKEN')
const repayment = await call(`/api/customer/loans/${loanId}/repay`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 50000, idempotency_key: `finance-repay-${suffix}`, transaction_pin: '2580' },
})
assert.equal(repayment.status, 201, JSON.stringify(repayment.body))
const paymentId = repayment.body.data.payment.id
dashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(dashboard.body.data.account.available_balance, '240000.00')

staffToken = admin.get('XSRF-TOKEN')
const reversed = await call(`/api/admin/payments/${paymentId}/reverse`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { reason: 'Finance smoke reversal' },
})
assert.equal(reversed.status, 200, JSON.stringify(reversed.body))
assert.equal(reversed.body.data.payment.status, 'reversed')
assert.equal(reversed.body.data.loan.outstanding_balance, '143500.00')
assert.equal(reversed.body.data.loan.total_paid, '0.00')
dashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(dashboard.body.data.account.available_balance, '290000.00')
const duplicateReverse = await call(`/api/admin/payments/${paymentId}/reverse`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { reason: 'Finance smoke reversal' },
})
assert.equal(duplicateReverse.status, 200)

// Full repayment, completion, deposit refund
token = customer.get('XSRF-TOKEN')
const finalRepayment = await call(`/api/customer/loans/${loanId}/repay`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 143500, idempotency_key: `finance-final-${suffix}`, transaction_pin: '2580' },
})
assert.equal(finalRepayment.status, 201, JSON.stringify(finalRepayment.body))
assert.equal(finalRepayment.body.data.loan.status, 'completed')
assert.equal(finalRepayment.body.data.loan.outstanding_balance, '0.00')

staffToken = admin.get('XSRF-TOKEN')
const refund = await call(`/api/admin/loans/${loanId}/deposit/refund`, { method: 'POST', jar: admin, csrf: staffToken })
assert.equal(refund.status, 200, JSON.stringify(refund.body))
assert.equal(refund.body.data.deposit.status, 'refunded')
assert.equal(refund.body.data.deposit.amount_collected, '10000.00')
const duplicateRefund = await call(`/api/admin/loans/${loanId}/deposit/refund`, { method: 'POST', jar: admin, csrf: staffToken })
assert.equal(duplicateRefund.status, 200)
dashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(dashboard.body.data.account.available_balance, '156500.00')

// Collections and payment reporting
const summary = await call('/api/admin/collections/summary', { jar: admin })
assert.equal(summary.status, 200, JSON.stringify(summary.body))
assert.ok(summary.body.data.active_loans >= 0)
const overdue = await call('/api/admin/collections/overdue', { jar: admin })
assert.equal(overdue.status, 200)
const upcoming = await call('/api/admin/collections/upcoming?days=30', { jar: admin })
assert.equal(upcoming.status, 200)
const payments = await call('/api/admin/payments?per_page=10', { jar: admin })
assert.equal(payments.status, 200)
assert.ok(payments.body.data.some((row) => row.id === paymentId && row.status === 'reversed'))

const reconciliation = await call('/api/admin/reconciliation', { jar: admin })
assert.equal(reconciliation.status, 200, JSON.stringify(reconciliation.body))
assert.equal(reconciliation.body.data.balanced, true)
assert.equal(reconciliation.body.data.trial_balanced, true)

console.log(JSON.stringify({
  ok: true,
  customer: { id: customerId, reference: registered.body.user.customer.reference },
  loan: { id: loanId, status: finalRepayment.body.data.loan.status, outstanding: finalRepayment.body.data.loan.outstanding_balance },
  reversal: { payment: paymentId, status: reversed.body.data.payment.status, restored: reversed.body.data.loan.outstanding_balance, duplicate_blocked: true },
  deposit: { status: refund.body.data.deposit.status, refunded: refund.body.data.deposit.amount_collected },
  wallet: dashboard.body.data.account.available_balance,
  collections: summary.body.data,
  reconciliation: { balanced: reconciliation.body.data.balanced, checked: reconciliation.body.data.checked },
}, null, 2))
