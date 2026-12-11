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
  return { status: response.status, body: json, headers: response.headers }
}

async function csrf(jar) {
  const response = await call('/sanctum/csrf-cookie', { jar })
  assert.equal(response.status, 204)
  return jar.get('XSRF-TOKEN')
}

const suffix = `${Date.now()}`
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const customer = new Jar()
let token = await csrf(customer)
const registered = await call('/api/auth/register', {
  method: 'POST', jar: customer, csrf: token,
  body: {
    first_name: 'Phase', last_name: 'Ten', email: `phase10-smoke-${suffix}@example.ng`, phone: `080${suffix.slice(-8)}`,
    password: 'TestPass!2026', password_confirmation: 'TestPass!2026', terms: true, privacy: true,
  },
})
assert.equal(registered.status, 201, JSON.stringify(registered.body))
const customerId = registered.body.user.customer.id

const dashboardAlias = await call('/api/customer/dashboard', { jar: customer })
assert.equal(dashboardAlias.status, 200, JSON.stringify(dashboardAlias.body))
assert.equal(dashboardAlias.body.data.account.account_number.startsWith('SBX'), true)

const currentUser = await call('/api/user', { jar: customer })
assert.equal(currentUser.status, 200)
assert.equal(currentUser.body.user.email, `phase10-smoke-${suffix}@example.ng`)

let onboardingToken = customer.get('XSRF-TOKEN')
const address = await call('/api/customer/addresses', {
  method: 'POST', jar: customer, csrf: onboardingToken,
  body: { type: 'residential', line1: '1 Phase Ten Street', city: 'Lagos', state: 'Lagos', is_primary: true },
})
assert.equal(address.status, 201, JSON.stringify(address.body))
const updatedAddress = await call(`/api/customer/addresses/${address.body.data.id}`, {
  method: 'PUT', jar: customer, csrf: onboardingToken, body: { line2: 'Phase Ten Estate' },
})
assert.equal(updatedAddress.status, 200, JSON.stringify(updatedAddress.body))
const business = await call('/api/customer/businesses', {
  method: 'POST', jar: customer, csrf: onboardingToken,
  body: { name: 'Phase Ten Ventures', sector: 'Retail', monthly_revenue: 250000, years_operating: 3, employees: 4 },
})
assert.equal(business.status, 201, JSON.stringify(business.body))
const guarantor = await call('/api/customer/guarantors', {
  method: 'POST', jar: customer, csrf: onboardingToken,
  body: { full_name: 'Phase Guarantor', phone: '08030000009', relationship: 'Sibling', id_type: 'nin', id_last4: '1234', consent: true },
})
assert.equal(guarantor.status, 201, JSON.stringify(guarantor.body))
const guarantorNoConsent = await call('/api/customer/guarantors', {
  method: 'POST', jar: customer, csrf: onboardingToken,
  body: { full_name: 'No Consent', phone: '08030000008', relationship: 'Friend' },
})
assert.equal(guarantorNoConsent.status, 422)

const selfieForm = new FormData()
selfieForm.append('selfie', new Blob([png], { type: 'image/png' }), 'selfie.png')
selfieForm.append('consent_biometric', 'true')
const selfieResponse = await fetch(`${base}/api/customer/kyc/face`, {
  method: 'POST', headers: { origin, cookie: customer.header(), 'x-xsrf-token': onboardingToken }, body: selfieForm,
})
customer.absorb(selfieResponse.headers)
const selfie = { status: selfieResponse.status, body: await selfieResponse.json() }
assert.equal(selfie.status, 202, JSON.stringify(selfie))
assert.equal(selfie.body.data.liveness_status, 'pending')
const onboardingProfile = await call('/api/customer/profile', { jar: customer })
assert.equal(onboardingProfile.body.data.addresses.length, 1)
assert.equal(onboardingProfile.body.data.addresses[0].line2, 'Phase Ten Estate')
assert.ok(onboardingProfile.body.data.kyc_record.face_captured_at)

const welcome = await call('/api/notifications', { jar: customer })
assert.equal(welcome.status, 200, JSON.stringify(welcome.body))
assert.ok(welcome.body.data.data.length >= 1)
assert.ok(welcome.body.unread >= 1)
assert.equal(welcome.body.data.data[0].type, 'welcome')
const notificationId = welcome.body.data.data[0].id
const markRead = await call(`/api/notifications/${notificationId}/read`, { method: 'POST', jar: customer })
assert.equal(markRead.status, 200, JSON.stringify(markRead.body))
const readAll = await call('/api/notifications/read-all', { method: 'POST', jar: customer })
assert.equal(readAll.status, 200)
const afterRead = await call('/api/notifications?unread=1', { jar: customer })
assert.equal(afterRead.body.unread, 0)

token = customer.get('XSRF-TOKEN')
const pin = await call('/api/customer/banking/pin', {
  method: 'POST', jar: customer, csrf: token, body: { current_password: 'TestPass!2026', pin: '2580', pin_confirmation: '2580' },
})
assert.equal(pin.status, 200)

const bvn = `6${suffix.slice(-10)}`
token = customer.get('XSRF-TOKEN')
const kycAlias = await call('/api/customer/kyc/submit', {
  method: 'POST', jar: customer, csrf: token,
  body: { bvn, declare_accurate: true, consent_verification: true },
})
assert.equal(kycAlias.status, 202, JSON.stringify(kycAlias.body))
assert.equal(JSON.stringify(kycAlias.body).includes(bvn), false)

// R2-backed document upload, list, download and admin review
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
const form = new FormData()
form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'phase10-identity.pdf')
form.append('type', 'identity')
form.append('title', 'Phase 10 identity document')
const uploadResponse = await fetch(`${base}/api/customer/documents`, {
  method: 'POST',
  headers: { origin, cookie: customer.header(), 'x-xsrf-token': token },
  body: form,
})
customer.absorb(uploadResponse.headers)
const upload = { status: uploadResponse.status, body: await uploadResponse.json() }
assert.equal(upload.status, 201, JSON.stringify(upload))
assert.equal(upload.body.data.mime_type, 'application/pdf')
assert.equal(upload.body.data.status, 'pending')
assert.equal(JSON.stringify(upload.body).includes('customers/'), false)

const documents = await call('/api/customer/documents', { jar: customer })
assert.equal(documents.status, 200)
assert.equal(documents.body.data.length, 2)
const documentId = documents.body.data.find((row) => row.type === 'identity').id

const download = await fetch(`${base}/api/customer/documents/${documentId}/download`, { headers: { origin, cookie: customer.header() } })
assert.equal(download.status, 200)
assert.equal(download.headers.get('content-type'), 'application/pdf')
assert.equal(Buffer.from(await download.arrayBuffer()).toString('utf8'), pdf.toString('utf8'))

const admin = new Jar()
let staffToken = await csrf(admin)
const staffLogin = await call('/api/auth/staff/login', {
  method: 'POST', jar: admin, csrf: staffToken, body: { email: 'admin@budgets.ng', password: 'BudgetS!Admin2026' },
})
assert.equal(staffLogin.status, 200, JSON.stringify(staffLogin.body))
const adminDownload = await fetch(`${base}/api/admin/kyc/documents/${documentId}/download`, { headers: { origin, cookie: admin.header() } })
assert.equal(adminDownload.status, 200)
staffToken = admin.get('XSRF-TOKEN')
const reviewed = await call(`/api/admin/kyc/documents/${documentId}/review`, {
  method: 'POST', jar: admin, csrf: staffToken, body: { status: 'approved', notes: 'Phase 10 document review' },
})
assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body))
assert.equal(reviewed.body.data.status, 'approved')

// Alias compatibility for savings contributions and application cancellation
token = customer.get('XSRF-TOKEN')
assert.equal((await call('/api/customer/banking/deposit', {
  method: 'POST', jar: customer, csrf: token, body: { amount: 5000, idempotency_key: `phase10-fund-${suffix}` },
})).status, 201)
const depositNotice = await call('/api/notifications?unread=1', { jar: customer })
assert.equal(depositNotice.body.unread >= 1, true)
token = customer.get('XSRF-TOKEN')
const goal = await call('/api/customer/savings-goals', {
  method: 'POST', jar: customer, csrf: token,
  body: { name: 'Phase 10 goal', target_amount: 5000, contribution_amount: 1000, target_date: '2027-06-30' },
})
assert.equal(goal.status, 201, JSON.stringify(goal.body))
token = customer.get('XSRF-TOKEN')
const contribution = await call(`/api/customer/savings-goals/${goal.body.data.id}/contributions`, {
  method: 'POST', jar: customer, csrf: token,
  body: { amount: 1000, idempotency_key: `phase10-contrib-${suffix}` },
})
assert.equal(contribution.status, 201, JSON.stringify(contribution.body))
assert.equal(contribution.body.data.goal.sandbox_balance, '1000.00')

token = customer.get('XSRF-TOKEN')
const updatedGoal = await call(`/api/customer/savings-goals/${goal.body.data.id}`, {
  method: 'PUT', jar: customer, csrf: token,
  body: { name: 'Phase 10 goal updated', target_amount: 6000 },
})
assert.equal(updatedGoal.status, 200, JSON.stringify(updatedGoal.body))
assert.equal(updatedGoal.body.data.name, 'Phase 10 goal updated')
const summaryDownload = await fetch(`${base}/api/customer/savings-goals/${goal.body.data.id}/summary`, { headers: { origin, cookie: customer.header() } })
assert.equal(summaryDownload.status, 200)
const summaryCsv = await summaryDownload.text()
assert.ok(summaryCsv.includes(goal.body.data.reference))

const imageForm = new FormData()
imageForm.append('image', new Blob([png], { type: 'image/png' }), 'goal.png')
imageForm.append('caption', 'Phase 10 goal image')
const imageUploadResponse = await fetch(`${base}/api/customer/savings-goals/${goal.body.data.id}/images`, {
  method: 'POST', headers: { origin, cookie: customer.header(), 'x-xsrf-token': token }, body: imageForm,
})
customer.absorb(imageUploadResponse.headers)
const imageUpload = { status: imageUploadResponse.status, body: await imageUploadResponse.json() }
assert.equal(imageUpload.status, 201, JSON.stringify(imageUpload))
const goalWithImage = await call(`/api/customer/savings-goals/${goal.body.data.id}`, { jar: customer })
assert.equal(goalWithImage.body.data.images.length, 1)
const imageDownload = await fetch(`${base}/api/customer/savings-goals/${goal.body.data.id}/images/${imageUpload.body.data.id}`, { headers: { origin, cookie: customer.header() } })
assert.equal(imageDownload.status, 200)
assert.equal(imageDownload.headers.get('content-type'), 'image/png')
const imageDelete = await call(`/api/customer/savings-goals/${goal.body.data.id}/images/${imageUpload.body.data.id}`, {
  method: 'DELETE', jar: customer, csrf: token,
})
assert.equal(imageDelete.status, 200)

token = customer.get('XSRF-TOKEN')
const complaint = await call('/api/customer/complaints', {
  method: 'POST', jar: customer, csrf: token,
  body: { category: 'transaction', subject: 'Phase 10 complaint', description: 'This is a phase ten support complaint for testing.' },
})
assert.equal(complaint.status, 201, JSON.stringify(complaint.body))
const complaintList = await call('/api/customer/complaints', { jar: customer })
assert.equal(complaintList.status, 200)
assert.equal(complaintList.body.data.total, 1)

token = customer.get('XSRF-TOKEN')
const application = await call('/api/customer/applications', {
  method: 'POST', jar: customer, csrf: token,
  body: { loan_product_id: 1, principal: 50000, duration_months: 3, purpose: 'Phase 10 cancellation' },
})
assert.equal(application.status, 201, JSON.stringify(application.body))
token = customer.get('XSRF-TOKEN')
const cancelled = await call(`/api/customer/applications/${application.body.data.id}/cancel`, { method: 'POST', jar: customer, csrf: token })
assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body))
assert.equal(cancelled.body.data.status, 'cancelled')

// Reconciliation
staffToken = admin.get('XSRF-TOKEN')
const supportQueue = await call('/api/admin/support', { jar: admin })
assert.equal(supportQueue.status, 200, JSON.stringify(supportQueue.body))
assert.ok(supportQueue.body.data.data.some((row) => row.id === complaint.body.data.id))
const resolvedComplaint = await call(`/api/admin/support/complaints/${complaint.body.data.id}`, {
  method: 'PUT', jar: admin, csrf: staffToken,
  body: { status: 'resolved', resolution: 'Resolved during the phase ten test.' },
})
assert.equal(resolvedComplaint.status, 200, JSON.stringify(resolvedComplaint.body))
assert.equal(resolvedComplaint.body.data.status, 'resolved')

const reconciliation = await call('/api/admin/reconciliation', { jar: admin })
assert.equal(reconciliation.status, 200, JSON.stringify(reconciliation.body))
assert.equal(reconciliation.body.data.balanced, true)
assert.equal(reconciliation.body.data.trial_balanced, true)
assert.equal(reconciliation.body.data.mismatches.length, 0)

console.log(JSON.stringify({
  ok: true,
  customer: { id: customerId, reference: registered.body.user.customer.reference },
  document: { id: documentId, status: reviewed.body.data.status, r2_round_trip: true, admin_download: true },
  compatibility: { user_alias: true, kyc_submit_alias: true, contributions_alias: true, cancel_alias: true },
  notifications: { welcome: true, mark_read: true, read_all: true, deposit_alert: true },
  savings: { update: true, summary_csv: true, image_round_trip: true },
  support: { complaint: complaint.body.data.reference, status: resolvedComplaint.body.data.status },
  onboarding: { address: updatedAddress.body.data.id, business: business.body.data.id, guarantor: guarantor.body.data.id, selfie: selfie.body.data.document.id },
  reconciliation: { checked: reconciliation.body.data.checked, balanced: reconciliation.body.data.balanced, trial_balanced: reconciliation.body.data.trial_balanced },
}, null, 2))
