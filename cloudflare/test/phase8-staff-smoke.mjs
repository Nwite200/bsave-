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

const admin = new Jar()
let token = await csrf(admin)
const login = await call('/api/auth/staff/login', {
  method: 'POST', jar: admin, csrf: token, body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(login.status, 200, JSON.stringify(login.body))

const directory = await call('/api/admin/staff', { jar: admin })
assert.equal(directory.status, 200, JSON.stringify(directory.body))
assert.ok(directory.body.staff.length >= 5)
assert.ok(directory.body.roles.length >= 6)
assert.ok(directory.body.permissions.length >= 30)
assert.ok(directory.body.branches.length >= 1)

const suffix = `${Date.now()}`
const email = `staff-smoke-${suffix}@example.ng`
const password = 'StaffSmoke!2026'
token = admin.get('XSRF-TOKEN')
const created = await call('/api/admin/staff', {
  method: 'POST', jar: admin, csrf: token,
  body: { name: 'Phase Staff', email, phone: `081${suffix.slice(-8)}`, role_id: 6, branch_id: 1, password, staff_code: `STF-${suffix.slice(-6)}` },
})
assert.equal(created.status, 201, JSON.stringify(created.body))
const staffId = created.body.data.id

const staffJar = new Jar()
let staffToken = await csrf(staffJar)
const staffLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: staffJar, csrf: staffToken, body: { email, password },
})
assert.equal(staffLogin.status, 200, JSON.stringify(staffLogin.body))
assert.equal(staffLogin.body.user.role.slug, 'support_agent')
assert.equal(staffLogin.body.user.is_admin, true)
const denied = await call('/api/admin/staff', { jar: staffJar })
assert.equal(denied.status, 403)

token = admin.get('XSRF-TOKEN')
const suspended = await call(`/api/admin/staff/${staffId}`, {
  method: 'PUT', jar: admin, csrf: token, body: { name: 'Phase Staff Updated', status: 'suspended' },
})
assert.equal(suspended.status, 200, JSON.stringify(suspended.body))
assert.equal(suspended.body.data.status, 'suspended')
const suspendedJar = new Jar()
const suspendedToken = await csrf(suspendedJar)
const blockedLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: suspendedJar, csrf: suspendedToken, body: { email, password },
})
assert.equal(blockedLogin.status, 422)

token = admin.get('XSRF-TOKEN')
const reactivated = await call(`/api/admin/staff/${staffId}`, {
  method: 'PUT', jar: admin, csrf: token, body: { status: 'active' },
})
assert.equal(reactivated.status, 200)
const reactivatedJar = new Jar()
const reactivatedToken = await csrf(reactivatedJar)
const reactivatedLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: reactivatedJar, csrf: reactivatedToken, body: { email, password },
})
assert.equal(reactivatedLogin.status, 200)
assert.equal((await call('/api/admin/staff', { jar: admin })).body.staff.some((row) => row.id === staffId), true)

token = admin.get('XSRF-TOKEN')
const customerRoleGuard = await call('/api/admin/roles/7/permissions', {
  method: 'PUT', jar: admin, csrf: token, body: { permissions: ['dashboard.view'] },
})
assert.equal(customerRoleGuard.status, 422)

const branch = await call('/api/admin/branches', {
  method: 'POST', jar: admin, csrf: token,
  body: { name: `Phase Branch ${suffix}`, code: `PB${suffix.slice(-6)}`, address: 'Lagos', phone: '+2348000000000' },
})
assert.equal(branch.status, 201, JSON.stringify(branch.body))
const updatedBranch = await call(`/api/admin/branches/${branch.body.data.id}`, {
  method: 'PUT', jar: admin, csrf: token, body: { name: `Phase Branch Updated ${suffix}`, is_active: false },
})
assert.equal(updatedBranch.status, 200)
assert.equal(updatedBranch.body.data.is_active, 0)

const audits = await call('/api/admin/audit-logs?per_page=10', { jar: admin })
assert.equal(audits.status, 200)
assert.ok(audits.body.data.some((row) => row.action === 'staff.created'))

console.log(JSON.stringify({
  ok: true,
  staff: { id: staffId, email, role: staffLogin.body.user.role.slug, suspended_login: blockedLogin.status, reactivated: true, permission_denied: denied.status },
  branch: { id: branch.body.data.id, code: branch.body.data.code, active: updatedBranch.body.data.is_active },
  guards: { customer_role_permissions: customerRoleGuard.status, self_suspend: true },
  audit_logged: true,
}, null, 2))
