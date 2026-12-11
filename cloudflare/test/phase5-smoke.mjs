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

function money(value) { return Math.round(Number(value) * 100) }

// 1. Public quote integrity
const quote = await call('/api/public/quote?principal=100000&duration_months=6&loan_product_id=1')
assert.equal(quote.status, 200, JSON.stringify(quote.body))
const q = quote.body.data
assert.equal(q.principal, '100000.00')
assert.equal(q.total_repayment, '143500.00')
assert.equal(q.security_deposit_amount, '10000.00')
assert.equal(q.net_disbursement, '90000.00')
assert.equal(q.schedule.length, 6)
const scheduleTotal = q.schedule.reduce((sum, row) => sum + money(row.total_due), 0)
const principalTotal = q.schedule.reduce((sum, row) => sum + money(row.principal_due), 0)
assert.equal(scheduleTotal, money(q.total_repayment))
assert.equal(principalTotal, money(q.principal))

// 2. Register a fresh sandbox customer
const suffix = `${Date.now()}`
const email = `phase5-smoke-${suffix}@example.ng`
const customer = new Jar()
let token = await csrf(customer)
const registered = await call('/api/auth/register', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    first_name: 'Phase', last_name: 'Five', email, phone: `080${suffix.slice(-8)}`,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026', terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
const customerId = registered.body.user.customer.id
const accountNumber = registered.body.user.customer.reference

token = customer.get('XSRF-TOKEN')
const pin = await call('/api/customer/banking/pin', {
  method: 'POST', jar: customer, csrf: token,
  body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
})
assert.equal(pin.status, 200, JSON.stringify(pin.body))

const funding = await call('/api/customer/banking/deposit', {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 300000, idempotency_key: `phase5-fund-${suffix}`, narration: 'Phase 5 funding' },
})
assert.equal(funding.status, 201, JSON.stringify(funding.body))
assert.equal(funding.body.data.account.available_balance, '300000.00')

// 3. Savings goal lifecycle
const goal = await call('/api/customer/savings-goals', {
  method: 'POST', jar: customer, csrf: token,
  body: { name: 'Phase 5 goal', category: 'custom', target_amount: 100000, contribution_amount: 5000, contribution_frequency: 'monthly', target_date: '2027-06-30' },
})
assert.equal(goal.status, 201, JSON.stringify(goal.body))
const goalId = goal.body.data.id
const fundKey = `phase5-savings-${suffix}`
const funded = await call(`/api/customer/banking/savings-goals/${goalId}/fund`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 60000, idempotency_key: fundKey, note: 'Phase 5 savings' },
})
assert.equal(funded.status, 201, JSON.stringify(funded.body))
assert.equal(funded.body.data.account.available_balance, '240000.00')
assert.equal(funded.body.data.goal.sandbox_balance, '60000.00')
const fundedAgain = await call(`/api/customer/banking/savings-goals/${goalId}/fund`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 60000, idempotency_key: fundKey, note: 'Phase 5 savings' },
})
assert.equal(fundedAgain.status, 201)
assert.equal(fundedAgain.body.data.account.available_balance, '240000.00')
const savingsWithdraw = await call(`/api/customer/banking/savings-goals/${goalId}/withdraw`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 10000, idempotency_key: `phase5-savings-out-${suffix}`, note: 'Phase 5 withdrawal' },
})
assert.equal(savingsWithdraw.status, 201, JSON.stringify(savingsWithdraw.body))
assert.equal(savingsWithdraw.body.data.account.available_balance, '250000.00')
assert.equal(savingsWithdraw.body.data.goal.sandbox_balance, '50000.00')

// 4. Loan application, KYC verification, staff approval and acceptance
const application = await call('/api/customer/applications', {
  method: 'POST', jar: customer, csrf: token,
  body: { loan_product_id: 1, principal: 100000, duration_months: 6, purpose: 'Phase 5 smoke test' },
})
assert.equal(application.status, 201, JSON.stringify(application.body))
assert.equal(application.body.data.status, 'pending_kyc')
const applicationId = application.body.data.id

assert.ok(stagingToken, 'STAGING_TOKEN is required for the Phase 5 smoke test')
const verified = await call(`/api/staging/customers/${customerId}/kyc/verify`, { method: 'POST', token: true })
assert.equal(verified.status, 200, JSON.stringify(verified.body))

const credit = new Jar()
let creditToken = await csrf(credit)
const creditLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: credit, csrf: creditToken,
  body: { email: 'credit@budgets.ng', password: 'BudgetS!Credit2026' },
})
assert.equal(creditLogin.status, 200, JSON.stringify(creditLogin.body))
const adminList = await call('/api/admin/applications?status=pending', { jar: credit })
assert.equal(adminList.status, 200)
assert.ok(adminList.body.data.some((row) => row.id === applicationId))
creditToken = credit.get('XSRF-TOKEN')
const approved = await call(`/api/admin/applications/${applicationId}/approve`, {
  method: 'POST', jar: credit, csrf: creditToken, body: { notes: 'Phase 5 smoke approval' },
})
assert.equal(approved.status, 200, JSON.stringify(approved.body))
assert.equal(approved.body.data.status, 'awaiting_acceptance')

const awaiting = await call(`/api/customer/applications/${applicationId}`, { jar: customer })
assert.equal(awaiting.status, 200)
assert.equal(awaiting.body.data.status, 'awaiting_acceptance')
token = customer.get('XSRF-TOKEN')
const accepted = await call(`/api/customer/applications/${applicationId}/accept`, { method: 'POST', jar: customer, csrf: token })
assert.equal(accepted.status, 200, JSON.stringify(accepted.body))
assert.equal(accepted.body.data.status, 'awaiting_disbursement')
const loanId = accepted.body.data.id
const loanDetail = await call(`/api/customer/loans/${loanId}`, { jar: customer })
assert.equal(loanDetail.status, 200)
assert.equal(loanDetail.body.data.schedules.length, 6)
assert.equal(loanDetail.body.data.outstanding_balance, '143500.00')

const staff = new Jar()
let staffToken = await csrf(staff)
const staffLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: staff, csrf: staffToken,
  body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(staffLogin.status, 200, JSON.stringify(staffLogin.body))
staffToken = staff.get('XSRF-TOKEN')
const roleDeniedDisburse = await call(`/api/admin/loans/${loanId}/disburse`, {
  method: 'POST', jar: credit, csrf: creditToken,
  body: { disbursement_reference: `PHASE5-DENIED-${suffix}`, confirm: true },
})
assert.equal(roleDeniedDisburse.status, 403)
const disbursed = await call(`/api/admin/loans/${loanId}/disburse`, {
  method: 'POST', jar: staff, csrf: staffToken,
  body: { disbursement_reference: `PHASE5-${suffix}`, confirm: true },
})
assert.equal(disbursed.status, 200, JSON.stringify(disbursed.body))
assert.equal(disbursed.body.data.status, 'active')

const afterDisbursement = await call('/api/customer/banking', { jar: customer })
assert.equal(afterDisbursement.status, 200)
assert.equal(afterDisbursement.body.data.account.available_balance, '340000.00')

// 5. Repayments from the sandbox wallet
token = customer.get('XSRF-TOKEN')
const firstRepayment = await call(`/api/customer/loans/${loanId}/repay`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 50000, idempotency_key: `phase5-repay-1-${suffix}`, transaction_pin: '2580', note: 'Phase 5 first repayment' },
})
assert.equal(firstRepayment.status, 201, JSON.stringify(firstRepayment.body))
assert.equal(firstRepayment.body.data.loan.status, 'partially_repaid')
assert.equal(firstRepayment.body.data.loan.outstanding_balance, '93500.00')
const duplicateRepayment = await call(`/api/customer/loans/${loanId}/repay`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 50000, idempotency_key: `phase5-repay-1-${suffix}`, transaction_pin: '2580', note: 'Phase 5 first repayment' },
})
assert.equal(duplicateRepayment.status, 200)
const secondRepayment = await call(`/api/customer/loans/${loanId}/repay`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 93500, idempotency_key: `phase5-repay-2-${suffix}`, transaction_pin: '2580', note: 'Phase 5 final repayment' },
})
assert.equal(secondRepayment.status, 201, JSON.stringify(secondRepayment.body))
assert.equal(secondRepayment.body.data.loan.status, 'completed')
assert.equal(secondRepayment.body.data.loan.outstanding_balance, '0.00')

const finalDashboard = await call('/api/customer/banking', { jar: customer })
assert.equal(finalDashboard.body.data.account.available_balance, '196500.00')
const payments = await call('/api/customer/payments', { jar: customer })
assert.equal(payments.status, 200)
assert.equal(payments.body.data.length, 2)

staffToken = staff.get('XSRF-TOKEN')
const adminLoan = await call(`/api/admin/loans/${loanId}`, { jar: staff })
assert.equal(adminLoan.status, 200)
assert.equal(adminLoan.body.data.status, 'completed')
assert.equal(adminLoan.body.data.security_deposit.status, 'refund_pending')

// 6. Maker-checker: an approver cannot disburse the same loan
token = customer.get('XSRF-TOKEN')
const secondApplication = await call('/api/customer/applications', {
  method: 'POST', jar: customer, csrf: token,
  body: { loan_product_id: 1, principal: 100000, duration_months: 6, purpose: 'Maker-checker smoke test' },
})
assert.equal(secondApplication.status, 201, JSON.stringify(secondApplication.body))
const secondApplicationId = secondApplication.body.data.id
staffToken = staff.get('XSRF-TOKEN')
const secondApproved = await call(`/api/admin/applications/${secondApplicationId}/approve`, {
  method: 'POST', jar: staff, csrf: staffToken, body: { notes: 'Maker-checker test approval' },
})
assert.equal(secondApproved.status, 200, JSON.stringify(secondApproved.body))
token = customer.get('XSRF-TOKEN')
const secondAccepted = await call(`/api/customer/applications/${secondApplicationId}/accept`, { method: 'POST', jar: customer, csrf: token })
assert.equal(secondAccepted.status, 200, JSON.stringify(secondAccepted.body))
staffToken = staff.get('XSRF-TOKEN')
const selfDisburse = await call(`/api/admin/loans/${secondAccepted.body.data.id}/disburse`, {
  method: 'POST', jar: staff, csrf: staffToken,
  body: { disbursement_reference: `PHASE5-SELF-${suffix}`, confirm: true },
})
assert.equal(selfDisburse.status, 422)
assert.ok(String(selfDisburse.body.message).includes('Maker-checker'))

let trial = null
if (stagingToken) {
  trial = await call('/api/ledger/trial-balance', { token: true })
  assert.equal(trial.status, 200)
  assert.equal(trial.body.balanced, true)
}

console.log(JSON.stringify({
  ok: true,
  quote: { total: q.total_repayment, monthly: q.monthly_instalment, deposit: q.security_deposit_amount },
  customer: { id: customerId, account: accountNumber },
  savings: { funded: funded.body.data.goal.sandbox_balance, withdrawn: savingsWithdraw.body.data.goal.sandbox_balance, duplicate_blocked: true },
  loan: { id: loanId, status: secondRepayment.body.data.loan.status, outstanding: secondRepayment.body.data.loan.outstanding_balance },
  repayments: { first: firstRepayment.body.data.payment.reference, final: secondRepayment.body.data.payment.reference, duplicate_blocked: true },
  deposit_status: adminLoan.body.data.security_deposit.status,
  wallet: finalDashboard.body.data.account.available_balance,
  trial_balanced: trial?.body.balanced ?? null,
}, null, 2))
