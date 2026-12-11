import assert from 'node:assert/strict'

const base = process.env.STAGING_BASE_URL ?? 'https://bsave-cloudflare-staging.easterntechexpo.workers.dev'
const origin = process.env.STAGING_ORIGIN ?? 'http://localhost:5175'

class Jar {
  cookies = new Map()

  absorb(headers) {
    const setCookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
    for (const value of setCookies) {
      const [pair, ...attributes] = value.split(';')
      const index = pair.indexOf('=')
      if (index < 0) continue
      const name = pair.slice(0, index).trim()
      const cookieValue = decodeURIComponent(pair.slice(index + 1).trim())
      if (attributes.some((attribute) => /max-age=0/i.test(attribute))) this.cookies.delete(name)
      else this.cookies.set(name, cookieValue)
    }
  }

  header() {
    return Array.from(this.cookies.entries()).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ')
  }

  get(name) {
    return this.cookies.get(name) ?? ''
  }
}

async function call(path, { method = 'GET', body, jar, csrf, noCsrf = false } = {}) {
  const headers = { origin }
  if (jar) headers.cookie = jar.header()
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (csrf && !noCsrf) headers['x-xsrf-token'] = csrf
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  jar?.absorb(response.headers)
  const text = await response.text()
  let json
  try { json = JSON.parse(text) } catch { json = { raw: text } }
  return { status: response.status, body: json, headers: response.headers }
}

async function csrf(jar) {
  const response = await call('/sanctum/csrf-cookie', { jar })
  assert.equal(response.status, 204)
  const token = jar.get('XSRF-TOKEN')
  assert.ok(token, 'CSRF cookie missing')
  return token
}

const results = {}

// 1. Staff auth + RBAC
const staff = new Jar()
let token = await csrf(staff)
const staffLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: staff, csrf: token,
  body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(staffLogin.status, 200, JSON.stringify(staffLogin.body))
assert.equal(staffLogin.body.user.is_admin, true)
assert.ok(staffLogin.body.user.permissions.includes('reports.view'))
const me = await call('/api/auth/me', { jar: staff })
assert.equal(me.status, 200)
assert.equal(me.body.user.email, 'admin@budgets.ng')
const adminPing = await call('/api/admin/ping', { jar: staff })
assert.equal(adminPing.status, 200)
results.staff = { email: me.body.user.email, is_admin: me.body.user.is_admin, permissions: me.body.user.permissions.length }

// 2. Customer login, profile, admin denial
const customer = new Jar()
token = await csrf(customer)
const customerLogin = await call('/api/auth/login', {
  method: 'POST', jar: customer, csrf: token,
  body: { email: 'customer@budgets.ng', password: 'BudgetS!Demo2026' },
})
assert.equal(customerLogin.status, 200, JSON.stringify(customerLogin.body))
assert.equal(customerLogin.body.user.is_admin, false)
assert.ok(customerLogin.body.user.customer?.reference)
const profile = await call('/api/customer/profile', { jar: customer })
assert.equal(profile.status, 200)
assert.equal(profile.body.data.reference, customerLogin.body.user.customer.reference)
const denied = await call('/api/admin/ping', { jar: customer })
assert.equal(denied.status, 403)
results.customer = { email: customerLogin.body.user.email, reference: profile.body.data.reference, kyc_status: profile.body.data.kyc_status }

// 3. Cross-role login rejection
const wrongPortal = new Jar()
token = await csrf(wrongPortal)
const staffViaCustomer = await call('/api/auth/login', {
  method: 'POST', jar: wrongPortal, csrf: token,
  body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(staffViaCustomer.status, 422)
const customerViaStaff = new Jar()
token = await csrf(customerViaStaff)
const customerViaStaffLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: customerViaStaff, csrf: token,
  body: { email: 'customer@budgets.ng', password: 'BudgetS!Demo2026' },
})
assert.equal(customerViaStaffLogin.status, 422)
results.crossRole = 'blocked'

// 4. Registration, session, account creation
const suffix = `${Date.now()}`
const email = `phase3-smoke-${suffix}@example.ng`
const phone = `080${suffix.slice(-8)}`
const fresh = new Jar()
token = await csrf(fresh)
const registered = await call('/api/auth/register', {
  method: 'POST', jar: fresh, csrf: token,
  body: {
    first_name: 'Phase', last_name: 'Smoke', email, phone,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026',
    terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
assert.equal(registered.body.user.email, email)
assert.equal(registered.body.user.customer.reference.startsWith('BSC-'), true)
const freshProfile = await call('/api/customer/profile', { jar: fresh })
assert.equal(freshProfile.status, 200)
assert.equal(freshProfile.body.data.email, email)
results.registration = { email, reference: freshProfile.body.data.reference }

// 5. KYC metadata, CSRF enforcement and logout
token = fresh.get('XSRF-TOKEN')
const kycDenied = await call('/api/customer/kyc/identity', {
  method: 'POST', jar: fresh, noCsrf: true,
  body: { bvn: '12345678901', declare_accurate: true, consent_verification: true },
})
assert.equal(kycDenied.status, 419)
const duplicateBvn = await call('/api/customer/kyc/identity', {
  method: 'POST', jar: fresh, csrf: token,
  body: { bvn: '12345678901', declare_accurate: true, consent_verification: true },
})
assert.equal(duplicateBvn.status, 422)
const uniqueBvn = `9${String(Date.now()).slice(-10)}`
const kycSubmit = await call('/api/customer/kyc/identity', {
  method: 'POST', jar: fresh, csrf: token,
  body: { bvn: uniqueBvn, declare_accurate: true, consent_verification: true },
})
assert.equal(kycSubmit.status, 202, JSON.stringify(kycSubmit.body))
assert.equal(kycSubmit.body.data.record.bvn_last4, uniqueBvn.slice(-4))
assert.equal(JSON.stringify(kycSubmit.body).includes(uniqueBvn), false)
const kycAfter = await call('/api/customer/kyc', { jar: fresh })
assert.equal(kycAfter.status, 200)
assert.equal(kycAfter.body.data.customer_kyc_status, 'pending')
assert.equal(kycAfter.body.data.record.bvn_last4, uniqueBvn.slice(-4))
const logout = await call('/api/auth/logout', { method: 'POST', jar: fresh, csrf: fresh.get('XSRF-TOKEN') })
assert.equal(logout.status, 200)
const afterLogout = await call('/api/auth/me', { jar: fresh })
assert.equal(afterLogout.status, 401)
results.kyc = { status: kycAfter.body.data.customer_kyc_status, bvn_last4: kycAfter.body.data.record.bvn_last4, csrf_enforced: true, logout_invalidates_session: true }

console.log(JSON.stringify({ ok: true, ...results }, null, 2))
