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

const admin = new Jar()
let token = await call('/sanctum/csrf-cookie', { jar: admin }).then(() => admin.get('XSRF-TOKEN'))
const login = await call('/api/auth/staff/login', {
  method: 'POST', jar: admin, csrf: token,
  body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(login.status, 200, JSON.stringify(login.body))
token = admin.get('XSRF-TOKEN')

const settings = await call('/api/admin/settings', { jar: admin })
assert.equal(settings.status, 200, JSON.stringify(settings.body))
assert.ok(settings.body.data.settings.some((row) => row.key === 'brand_name'))
const phone = settings.body.data.settings.find((row) => row.key === 'support_phone')
assert.ok(phone)
const updatedSettings = await call('/api/admin/settings', {
  method: 'PUT', jar: admin, csrf: token,
  body: { settings: [{ key: 'support_phone', value: '+234 800 111 2222' }] },
})
assert.equal(updatedSettings.status, 200, JSON.stringify(updatedSettings.body))
assert.equal(updatedSettings.body.data.updated, 1)
const afterSettings = await call('/api/admin/settings', { jar: admin })
assert.equal(afterSettings.body.data.settings.find((row) => row.key === 'support_phone').value, '+234 800 111 2222')
const blockedSetting = await call('/api/admin/settings', {
  method: 'PUT', jar: admin, csrf: token,
  body: { settings: [{ key: 'live_lending_enabled', value: '1' }] },
})
assert.equal(blockedSetting.status, 422)

const products = await call('/api/admin/products', { jar: admin })
assert.equal(products.status, 200)
assert.ok(products.body.data.length >= 4)
const suffix = `${Date.now()}`
const slug = `phase-config-${suffix}`
const created = await call('/api/admin/products', {
  method: 'POST', jar: admin, csrf: token,
  body: {
    name: 'Phase Config Product', slug, category: 'personal', description: 'Configuration smoke product.',
    min_amount: 10000, max_amount: 500000, min_duration_months: 3, max_duration_months: 12,
    monthly_interest_rate: 0.06, insurance_rate: 0.05, annual_charge_rate: 0.05, security_deposit_rate: 0.1,
  },
})
assert.equal(created.status, 201, JSON.stringify(created.body))
assert.equal(created.body.data.slug, slug)
const productId = created.body.data.id
const updated = await call(`/api/admin/products/${productId}`, {
  method: 'PUT', jar: admin, csrf: token,
  body: { name: 'Phase Config Product Updated', min_amount: 20000 },
})
assert.equal(updated.status, 200, JSON.stringify(updated.body))
assert.equal(updated.body.data.name, 'Phase Config Product Updated')
const publicBefore = await call('/api/public/products')
assert.ok(publicBefore.body.data.some((row) => row.id === productId))
const toggled = await call(`/api/admin/products/${productId}/toggle`, { method: 'POST', jar: admin, csrf: token })
assert.equal(toggled.status, 200)
assert.equal(toggled.body.data.is_active, 0)
const publicAfter = await call('/api/public/products')
assert.equal(publicAfter.body.data.some((row) => row.id === productId), false)

const report = await call('/api/admin/reports/collections', { jar: admin })
assert.equal(report.status, 200, JSON.stringify(report.body))
assert.ok(report.body.summary)
assert.ok(Array.isArray(report.body.by_channel))
assert.ok(Array.isArray(report.body.daily))
const deposits = await call('/api/admin/security-deposits', { jar: admin })
assert.equal(deposits.status, 200)
assert.ok(Array.isArray(deposits.body.data))
const insurance = await call('/api/admin/insurance', { jar: admin })
assert.equal(insurance.status, 200)
assert.ok(Array.isArray(insurance.body.data))

const trial = await call('/api/admin/banking/trial-balance', { jar: admin })
assert.equal(trial.status, 200)
assert.equal(trial.body.data.balanced, true)

console.log(JSON.stringify({
  ok: true,
  settings: { groups: Object.keys(settings.body.data.groups), updated: true, blocked_live_lending: true },
  product: { id: productId, slug, updated: updated.body.data.name, active_after_toggle: toggled.body.data.is_active, hidden_publicly: true },
  reports: { collections: true, security_deposits: deposits.body.data.length, insurance: insurance.body.data.length },
  trial_balanced: trial.body.data.balanced,
}, null, 2))
