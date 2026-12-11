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

async function newCustomer(label) {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`
  const jar = new Jar()
  let token = await csrf(jar)
  const registered = await call('/api/auth/register', {
    method: 'POST', jar, csrf: token,
    body: {
      first_name: label, last_name: 'Admin', email: `phase8-${label.toLowerCase()}-${suffix}@example.ng`,
      phone: `081${suffix.slice(-8)}`, password: 'TestPass!2026', password_confirmation: 'TestPass!2026',
      terms: true, privacy: true,
    },
  })
  assert.equal(registered.status, 201, JSON.stringify(registered.body))
  token = jar.get('XSRF-TOKEN')
  assert.equal((await call('/api/customer/banking/pin', {
    method: 'POST', jar, csrf: token, body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
  })).status, 200)
  return { jar, customer: registered.body.user.customer, token: jar.get('XSRF-TOKEN') }
}

const admin = new Jar()
let staffToken = await csrf(admin)
const staffLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: admin, csrf: staffToken,
  body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(staffLogin.status, 200, JSON.stringify(staffLogin.body))

// 1. Dashboard, customers, KYC review, audit
const dashboard = await call('/api/admin/dashboard', { jar: admin })
assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body))
assert.ok(dashboard.body.data.summary.customers >= 1)

const customerA = await newCustomer('Alpha')
const kycCustomer = await newCustomer('Kyc')
const bvn = `3${String(Date.now()).slice(-10)}`
kycCustomer.token = kycCustomer.jar.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/kyc/identity', {
  method: 'POST', jar: kycCustomer.jar, csrf: kycCustomer.token,
  body: { bvn, declare_accurate: true, consent_verification: true },
})).status, 202)

const list = await call('/api/admin/customers?search=Kyc&per_page=50', { jar: admin })
assert.equal(list.status, 200)
assert.ok(list.body.data.some((row) => row.id === kycCustomer.customer.id))
const detail = await call(`/api/admin/customers/${kycCustomer.customer.id}`, { jar: admin })
assert.equal(detail.status, 200, JSON.stringify(detail.body))
assert.equal(detail.body.data.id, kycCustomer.customer.id)

const kycQueue = await call('/api/admin/kyc?status=pending', { jar: admin })
assert.equal(kycQueue.status, 200)
assert.ok(kycQueue.body.data.some((row) => row.customer_id === kycCustomer.customer.id))
const kycDetail = await call(`/api/admin/kyc/${kycCustomer.customer.id}`, { jar: admin })
assert.equal(kycDetail.status, 200)
assert.equal(kycDetail.body.data.bvn_fingerprint, undefined)
staffToken = admin.get('XSRF-TOKEN')
const verified = await call(`/api/admin/kyc/${kycCustomer.customer.id}/verify`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { notes: 'Phase 8 verification' },
})
assert.equal(verified.status, 200, JSON.stringify(verified.body))
const profile = await call('/api/customer/profile', { jar: kycCustomer.jar })
assert.equal(profile.body.data.kyc_status, 'verified')

// 2. Ajo approval and rejection
const ajoA = await call('/api/customer/ajo-groups', {
  method: 'POST', jar: customerA.jar, csrf: customerA.token,
  body: {
    name: 'Phase Eight Approve', contribution_amount: 5000, frequency: 'monthly', member_limit: 5,
    start_date: '2027-02-01', members: [{ name: 'Ajo Member', phone: '08030000111' }],
  },
})
assert.equal(ajoA.status, 201, JSON.stringify(ajoA.body))
staffToken = admin.get('XSRF-TOKEN')
const ajoQueue = await call('/api/admin/ajo-groups?status=pending_approval', { jar: admin })
assert.equal(ajoQueue.status, 200)
assert.ok(ajoQueue.body.data.some((row) => row.id === ajoA.body.data.id))
const approved = await call(`/api/admin/ajo-groups/${ajoA.body.data.id}/approve`, { method: 'POST', jar: admin, csrf: staffToken })
assert.equal(approved.status, 200, JSON.stringify(approved.body))
assert.equal(approved.body.data.status, 'active')
assert.equal(approved.body.data.schedule.length, 2)

const ajoB = await call('/api/customer/ajo-groups', {
  method: 'POST', jar: customerA.jar, csrf: customerA.token,
  body: {
    name: 'Phase Eight Reject', contribution_amount: 5000, frequency: 'monthly', member_limit: 5,
    start_date: '2027-02-01', members: [{ name: 'Ajo Member Two', phone: '08030000112' }],
  },
})
assert.equal(ajoB.status, 201)
staffToken = admin.get('XSRF-TOKEN')
const rejected = await call(`/api/admin/ajo-groups/${ajoB.body.data.id}/reject`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { reason: 'Incomplete member details' },
})
assert.equal(rejected.status, 200, JSON.stringify(rejected.body))
assert.equal(rejected.body.data.status, 'rejected')

// 3. Daily savings credit and duplicate control
staffToken = admin.get('XSRF-TOKEN')
const creditKey = `phase8-daily-${Date.now()}`
const credited = await call('/api/admin/daily-savings/credit', {
  method: 'POST', jar: admin, csrf: staffToken,
  body: { customer_id: customerA.customer.id, amount: 1500, idempotency_key: creditKey, note: 'Phase 8 collection' },
})
assert.equal(credited.status, 201, JSON.stringify(credited.body))
assert.equal(credited.body.data.transaction.amount, '1500.00')
const duplicateCredit = await call('/api/admin/daily-savings/credit', {
  method: 'POST', jar: admin, csrf: staffToken,
  body: { customer_id: customerA.customer.id, amount: 1500, idempotency_key: creditKey, note: 'Phase 8 collection' },
})
assert.equal(duplicateCredit.status, 200)
const sameDay = await call('/api/admin/daily-savings/credit', {
  method: 'POST', jar: admin, csrf: staffToken,
  body: { customer_id: customerA.customer.id, amount: 500, idempotency_key: `${creditKey}-2`, note: 'Second collection' },
})
assert.equal(sameDay.status, 422)
const dailyList = await call('/api/admin/daily-savings', { jar: admin })
assert.equal(dailyList.status, 200)
const account = dailyList.body.data.find((row) => row.customer_id === customerA.customer.id)
assert.equal(account.balance, '1500.00')
const customerDaily = await call('/api/customer/daily-savings', { jar: customerA.jar })
assert.equal(customerDaily.body.data.collected_total, '1500.00')

// 4. Banking and reports
const accounts = await call('/api/admin/banking/accounts', { jar: admin })
assert.equal(accounts.status, 200, JSON.stringify(accounts.body))
assert.ok(accounts.body.data.length >= 1)
const transactions = await call('/api/admin/banking/transactions?per_page=10', { jar: admin })
assert.equal(transactions.status, 200, JSON.stringify(transactions.body))
assert.ok(transactions.body.data.length >= 1)
const trial = await call('/api/admin/banking/trial-balance', { jar: admin })
assert.equal(trial.status, 200)
assert.equal(trial.body.data.balanced, true)
const portfolio = await call('/api/admin/reports/portfolio', { jar: admin })
assert.equal(portfolio.status, 200)
const payouts = await call('/api/admin/payouts', { jar: admin })
assert.equal(payouts.status, 200)
const wallets = await call('/api/admin/alatpay', { jar: admin })
assert.equal(wallets.status, 200)
const audits = await call('/api/admin/audit-logs', { jar: admin })
assert.equal(audits.status, 200)
assert.ok(audits.body.data.length >= 2)

// 5. VIP investment lifecycle through admin advance
const kycCustomer2 = kycCustomer
kycCustomer2.token = kycCustomer2.jar.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/banking/deposit', {
  method: 'POST', jar: kycCustomer2.jar, csrf: kycCustomer2.token,
  body: { amount: 100000, idempotency_key: `phase8-vip-fund-${Date.now()}` },
})).status, 201)
kycCustomer2.token = kycCustomer2.jar.get('XSRF-TOKEN')
const vip = await call('/api/customer/vip-investments', {
  method: 'POST', jar: kycCustomer2.jar, csrf: kycCustomer2.token,
  body: { amount: 50000, idempotency_key: `phase8-vip-${Date.now()}`, transaction_pin: '2580' },
})
assert.equal(vip.status, 201, JSON.stringify(vip.body))
const vipList = await call('/api/admin/vip-investments', { jar: admin })
assert.equal(vipList.status, 200)
assert.ok(vipList.body.data.some((row) => row.id === vip.body.data.id))

for (let month = 1; month <= 12; month++) {
  staffToken = admin.get('XSRF-TOKEN')
  const advance = await call(`/api/admin/vip-investments/${vip.body.data.id}/advance`, { method: 'POST', jar: admin, csrf: staffToken })
  assert.equal(advance.status, month === 1 ? 201 : 201, JSON.stringify(advance.body))
}
const vipAfter = await call(`/api/customer/vip-investments/${vip.body.data.id}`, { jar: kycCustomer2.jar })
assert.equal(vipAfter.body.data.status, 'completed')
assert.equal(vipAfter.body.data.payouts_made, 12)
const vipDashboard = await call('/api/customer/banking', { jar: kycCustomer2.jar })
assert.equal(vipDashboard.body.data.account.available_balance, '115000.00')

const finalTrial = await call('/api/admin/banking/trial-balance', { jar: admin })
assert.equal(finalTrial.body.data.balanced, true)

console.log(JSON.stringify({
  ok: true,
  dashboard_customers: dashboard.body.data.summary.customers,
  kyc: { customer: kycCustomer.customer.reference, status: 'verified' },
  ajo: { approved_schedule: approved.body.data.schedule.length, rejected_status: rejected.body.data.status },
  daily_savings: { balance: account.balance, duplicate_blocked: true },
  banking: { accounts: accounts.body.data.length, transactions: transactions.body.meta.total, trial_balanced: trial.body.data.balanced },
  vip: { reference: vip.body.data.reference, payouts: vipAfter.body.data.payouts_made, status: vipAfter.body.data.status, wallet: vipDashboard.body.data.account.available_balance },
  audit_logs: audits.body.meta.total,
}, null, 2))
