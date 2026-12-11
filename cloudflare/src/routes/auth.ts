import type { Env } from '../http'
import { clientIp, isEmail, json, jsonCookies, normalisePhone, rateLimit, validationError } from '../http'
import { hmacSha256Hex } from '../auth/crypto'
import { hashPassword, needsRehash, verifyPassword } from '../auth/password'
import { notify } from '../notifications'
import {
  authenticatedCsrfValid, clearSessionCookies, createSession, findSession, preAuthCsrfValid,
  revokeSession, sessionCookies,
} from '../auth/session'
import {
  customerForUser, documentsForCustomer, findUserByEmail, isAdminUser, isCustomerUser,
  kycForCustomer, loadUser, userPayload,
} from '../auth/users'

async function audit(env: Env, request: Request, userId: number | null, action: string, description: string, metadata?: Record<string, unknown>) {
  await env.DB.prepare(
    'INSERT INTO worker_audit_logs (id, user_id, action, description, ip, user_agent, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(
    crypto.randomUUID(), userId, action, description,
    clientIp(request), (request.headers.get('user-agent') ?? '').slice(0, 300),
    metadata ? JSON.stringify(metadata) : null, new Date().toISOString(),
  ).run()
}

async function body(request: Request): Promise<Record<string, any>> {
  try {
    const value = await request.json()
    return value && typeof value === 'object' ? value as Record<string, any> : {}
  } catch {
    return {}
  }
}

async function credentials(env: Env, request: Request, staff: boolean) {
  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!isEmail(payload.email)) errors.email = ['Enter a valid email address.']
  if (typeof payload.password !== 'string' || payload.password.length < 1) errors.password = ['Enter your password.']
  if (Object.keys(errors).length) return { error: validationError(request, errors) }

  if (!preAuthCsrfValid(request)) return { error: json({ message: 'CSRF token mismatch.' }, 419, request) }
  if (!(await rateLimit(env, `login:${clientIp(request)}`, 30, 60))) {
    return { error: json({ message: 'Too many sign-in attempts. Try again shortly.' }, 429, request) }
  }

  const user = await findUserByEmail(env, String(payload.email).toLowerCase())
  if (!user || !(await verifyPassword(env, String(payload.password), String(user.password)))) {
    await audit(env, request, null, 'auth.failed', 'Failed sign-in attempt', { email: String(payload.email).toLowerCase() })
    return { error: validationError(request, { email: ['The provided credentials are incorrect.'] }) }
  }
  if (user.status !== 'active') return { error: validationError(request, { email: ['This account is not active. Contact support.'] }) }

  const loaded = await loadUser(env, user.id)
  if (staff && loaded?.role_slug === 'customer') {
    return { error: validationError(request, { email: ['Staff credentials are incorrect. Use the customer sign-in for customer accounts.'] }) }
  }
  if (!staff && loaded?.role_slug !== 'customer') {
    return { error: validationError(request, { email: ['Staff accounts must sign in at the staff portal.'] }) }
  }
  if (Number(user.two_factor_enabled) === 1) {
    return { error: json({ message: 'Two-factor authentication is not yet enabled on the Cloudflare staging API.' }, 501, request) }
  }
  if (needsRehash(env, String(user.password))) {
    await env.DB.prepare('UPDATE users SET password = ?, updated_at = ? WHERE id = ?')
      .bind(await hashPassword(env, String(payload.password)), new Date().toISOString(), user.id).run()
  }

  const session = await createSession(env, user.id, request)
  await audit(env, request, user.id, staff ? 'auth.staff_login' : 'auth.login', 'User signed in')
  return { user: loaded, session }
}

export async function login(env: Env, request: Request): Promise<Response> {
  const result = await credentials(env, request, false)
  if (result.error) return result.error
  return jsonCookies({ user: userPayload(result.user) }, 200, request, sessionCookies(result.session.token, result.session.csrf, request))
}

export async function staffLogin(env: Env, request: Request): Promise<Response> {
  const result = await credentials(env, request, true)
  if (result.error) return result.error
  return jsonCookies({ user: userPayload(result.user) }, 200, request, sessionCookies(result.session.token, result.session.csrf, request))
}

export async function me(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user) return json({ message: 'Unauthenticated.' }, 401, request)
  return json({ user: userPayload(user) }, 200, request)
}

export async function logout(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (session) {
    if (!(await authenticatedCsrfValid(request, session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
    await revokeSession(env, session)
    await audit(env, request, session.user_id, 'auth.logout', 'User signed out')
  }
  return jsonCookies({ message: 'Signed out.' }, 200, request, clearSessionCookies(request))
}

export async function register(env: Env, request: Request): Promise<Response> {
  if (!preAuthCsrfValid(request)) return json({ message: 'CSRF token mismatch.' }, 419, request)
  if (!(await rateLimit(env, `register:${clientIp(request)}`, 20, 60))) {
    return json({ message: 'Too many registration attempts. Try again shortly.' }, 429, request)
  }

  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.first_name || String(payload.first_name).trim().length < 2) errors.first_name = ['Enter your first name.']
  if (!payload.last_name || String(payload.last_name).trim().length < 2) errors.last_name = ['Enter your last name.']
  if (!isEmail(payload.email)) errors.email = ['Enter a valid email address.']
  if (!/^(\+?234|0)[789][01]\d{8}$/.test(String(payload.phone ?? ''))) errors.phone = ['Enter a valid Nigerian mobile number.']
  if (typeof payload.password !== 'string' || payload.password.length < 10) errors.password = ['Use at least 10 characters.']
  if (payload.password !== payload.password_confirmation) errors.password = ['The password confirmation does not match.']
  if (payload.terms !== true) errors.terms = ['You must accept the terms and conditions.']
  if (payload.privacy !== true) errors.privacy = ['You must accept the privacy notice.']
  if (Object.keys(errors).length) return validationError(request, errors)

  const email = String(payload.email).toLowerCase()
  const phone = normalisePhone(String(payload.phone))
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ? OR phone = ?').bind(email, phone).first()
  if (existing) return validationError(request, { email: ['An account already exists for this email or phone number.'] })

  const role: any = await env.DB.prepare("SELECT id FROM roles WHERE slug = 'customer'").first()
  if (!role) return json({ message: 'Customer role is not configured.' }, 503, request)

  const now = new Date().toISOString()
  const passwordHash = await hashPassword(env, String(payload.password))
  const name = `${String(payload.first_name).trim()} ${String(payload.last_name).trim()}`

  let userId: number
  let customerId: number
  try {
    const user = await env.DB.prepare(
      'INSERT INTO users (name, email, email_verified_at, password, role_id, phone, status, two_factor_enabled, created_at, updated_at, is_demo) VALUES (?, ?, NULL, ?, ?, ?, ?, 0, ?, ?, 1) RETURNING id',
    ).bind(name, email, passwordHash, role.id, phone, 'active', now, now).first() as any
    userId = Number(user.id)

    const customer = await env.DB.prepare(
      'INSERT INTO customers (user_id, reference, first_name, last_name, phone, email, employment_type, kyc_status, onboarding_step, created_at, updated_at, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1) RETURNING id',
    ).bind(
      userId, `BSC-${String(userId).padStart(6, '0')}`, String(payload.first_name).trim(),
      String(payload.last_name).trim(), phone, email, 'employed', 'not_started', 'profile', now, now,
    ).first() as any
    customerId = Number(customer.id)

    await env.DB.prepare(
      'INSERT INTO sandbox_accounts (customer_id, reference, account_number, account_name, currency, ledger_balance, available_balance, status, is_sandbox, tier, per_transaction_limit, daily_out_limit, monthly_out_limit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, 0, ?, 1, ?, ?, ?, ?, ?, ?)',
    ).bind(
      customerId, `SBA-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      `SBX${String(customerId).padStart(8, '0')}`, name, 'NGN', 'active', 'sandbox', '1000000', '2000000', '5000000', now, now,
    ).run()

    for (const type of ['terms', 'privacy', 'data_processing']) {
      await env.DB.prepare(
        'INSERT INTO customer_consents (customer_id, type, version, granted, ip_address, user_agent, granted_at, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)',
      ).bind(customerId, type, '1.0', clientIp(request), (request.headers.get('user-agent') ?? '').slice(0, 300), now, now, now).run()
    }
  } catch (error: any) {
    return validationError(request, { email: ['Could not create the account. The email or phone may already be in use.'] })
  }

  // Create the per-customer wallet account in the authoritative ledger.
  try {
    await env.LEDGER.get(env.LEDGER.idFromName('NGN')).fetch('https://ledger/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: `wallet:${customerId}`,
        owner_type: 'customer',
        owner_id: String(customerId),
        code: 'WALLET',
        name: `Wallet ${customerId}`,
        type: 'liability',
        normal_balance: 'credit',
        currency: 'NGN',
      }),
    })
  } catch {
    // The ledger account can be repaired by a reconciliation job; do not fail registration.
  }

  const loaded = await loadUser(env, userId)
  const session = await createSession(env, userId, request)
  await audit(env, request, userId, 'auth.registered', 'Customer account created', { customer_id: customerId })
  await notify(env, userId, 'welcome', 'Welcome to Budget S', 'Your account is ready. Complete KYC to unlock every feature.', { customer_id: customerId })
  return jsonCookies({
    message: 'Account created.',
    user: userPayload(loaded),
    kyc: null,
  }, 201, request, sessionCookies(session.token, session.csrf, request))
}

export async function adminPing(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isAdminUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  return json({ user: userPayload(user), ok: true }, 200, request)
}

export async function customerProfile(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isCustomerUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  const customer = await customerForUser(env, session.user_id)
  if (!customer) return json({ message: 'Customer profile not found.' }, 404, request)
  const kyc = await kycForCustomer(env, customer.id)
  const documents = await documentsForCustomer(env, customer.id)
  const addresses = await env.DB.prepare('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_primary DESC, id').bind(customer.id).all()
  return json({
    data: {
      ...customer,
      full_name: [customer.first_name, customer.middle_name, customer.last_name].filter(Boolean).join(' '),
      kyc_record: kyc ? maskedKyc(kyc) : null,
      documents,
      addresses: addresses.results ?? [],
    },
  }, 200, request)
}

export async function updateProfile(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  if (!(await authenticatedCsrfValid(request, session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isCustomerUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  const customer = await customerForUser(env, session.user_id)
  if (!customer) return json({ message: 'Customer profile not found.' }, 404, request)

  const payload = await body(request)
  const allowed = [
    'first_name', 'middle_name', 'last_name', 'date_of_birth', 'gender', 'marital_status', 'phone',
    'employment_type', 'employer_name', 'job_title', 'employment_started_on', 'monthly_income',
    'other_monthly_income', 'business_name', 'business_registration_number', 'business_sector',
    'business_address', 'next_of_kin_name', 'next_of_kin_phone', 'next_of_kin_relationship',
  ]
  const updates: Record<string, any> = {}
  for (const key of allowed) {
    if (payload[key] !== undefined) updates[key] = payload[key] === '' ? null : payload[key]
  }
  if (updates.phone) {
    if (!/^(\+?234|0)[789][01]\d{8}$/.test(String(updates.phone))) return validationError(request, { phone: ['Enter a valid Nigerian mobile number.'] })
    updates.phone = normalisePhone(String(updates.phone))
  }
  if (!Object.keys(updates).length) return json({ message: 'No profile changes supplied.' }, 422, request)

  const sensitive = ['date_of_birth', 'phone', 'first_name', 'last_name'].some((key) => key in updates)
  if (sensitive && customer.kyc_status === 'verified') updates.kyc_status = 'pending'

  const columns = Object.keys(updates)
  const assignments = columns.map((column) => `${column} = ?`).join(', ')
  updates.updated_at = new Date().toISOString()
  const values = [...columns.map((column) => updates[column]), updates.updated_at, customer.id]
  await env.DB.prepare(`UPDATE customers SET ${assignments}, updated_at = ? WHERE id = ?`).bind(...values).run()

  if (updates.first_name || updates.last_name) {
    const fresh = await customerForUser(env, session.user_id)
    await env.DB.prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?')
      .bind([fresh.first_name, fresh.middle_name, fresh.last_name].filter(Boolean).join(' '), updates.updated_at, session.user_id).run()
  }

  await audit(env, request, session.user_id, 'customer.profile_updated', 'Customer profile updated', { fields: columns })
  const fresh = await customerForUser(env, session.user_id)
  return json({
    message: 'Profile updated.',
    data: { ...fresh, full_name: [fresh.first_name, fresh.middle_name, fresh.last_name].filter(Boolean).join(' ') },
  }, 200, request)
}

export async function kycStatus(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isCustomerUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  const customer = await customerForUser(env, session.user_id)
  if (!customer) return json({ message: 'Customer profile not found.' }, 404, request)
  const record = await kycForCustomer(env, customer.id)
  return json({
    data: {
      customer_kyc_status: customer.kyc_status,
      record: record ? maskedKyc(record) : null,
      documents: await documentsForCustomer(env, customer.id),
      verifications: [],
      provider_mode: 'awaiting_provider',
    },
  }, 200, request)
}

export async function submitKycIdentity(env: Env, request: Request): Promise<Response> {
  const session = await findSession(env, request)
  if (!session) return json({ message: 'Unauthenticated.' }, 401, request)
  if (!(await authenticatedCsrfValid(request, session))) return json({ message: 'CSRF token mismatch.' }, 419, request)
  const user = await loadUser(env, session.user_id)
  if (!user || !isCustomerUser(user)) return json({ message: 'Forbidden.' }, 403, request)
  const customer = await customerForUser(env, session.user_id)
  if (!customer) return json({ message: 'Customer profile not found.' }, 404, request)

  const payload = await body(request)
  const errors: Record<string, string[]> = {}
  if (!payload.bvn && !payload.nin) errors.bvn = ['Provide a BVN or a NIN.']
  if (payload.bvn && !/^\d{11}$/.test(String(payload.bvn))) errors.bvn = ['Enter a valid 11-digit BVN.']
  if (payload.nin && !/^\d{11}$/.test(String(payload.nin))) errors.nin = ['Enter a valid 11-digit NIN.']
  if (payload.declare_accurate !== true) errors.declare_accurate = ['Confirm the identity details are accurate.']
  if (payload.consent_verification !== true) errors.consent_verification = ['Consent to identity verification is required.']
  if (Object.keys(errors).length) return validationError(request, errors)

  const secret = String(env.KYC_FINGERPRINT_KEY ?? '')
  if (!secret) return json({ message: 'KYC fingerprint key is not configured.' }, 503, request)

  const now = new Date().toISOString()
  const bvnFingerprint = payload.bvn ? await hmacSha256Hex(String(payload.bvn), secret) : null
  const ninFingerprint = payload.nin ? await hmacSha256Hex(String(payload.nin), secret) : null

  if (bvnFingerprint) {
    const linked = await env.DB.prepare('SELECT id FROM customer_kyc_records WHERE bvn_fingerprint = ? AND customer_id != ?').bind(bvnFingerprint, customer.id).first()
    if (linked) return validationError(request, { bvn: ['This BVN is already linked to another account.'] })
  }
  if (ninFingerprint) {
    const linked = await env.DB.prepare('SELECT id FROM customer_kyc_records WHERE nin_fingerprint = ? AND customer_id != ?').bind(ninFingerprint, customer.id).first()
    if (linked) return validationError(request, { nin: ['This NIN is already linked to another account.'] })
  }

  const existing = await kycForCustomer(env, customer.id)

  if (existing) {
    await env.DB.prepare(`
      UPDATE customer_kyc_records SET
        bvn_last4 = COALESCE(?, bvn_last4), bvn_fingerprint = COALESCE(?, bvn_fingerprint),
        bvn_status = CASE WHEN ? IS NULL THEN bvn_status ELSE 'pending_provider' END,
        nin_last4 = COALESCE(?, nin_last4), nin_fingerprint = COALESCE(?, nin_fingerprint),
        nin_status = CASE WHEN ? IS NULL THEN nin_status ELSE 'pending_provider' END,
        overall_status = 'pending', updated_at = ?
      WHERE customer_id = ?
    `).bind(
      payload.bvn ? String(payload.bvn).slice(-4) : null, bvnFingerprint, payload.bvn ? 1 : null,
      payload.nin ? String(payload.nin).slice(-4) : null, ninFingerprint, payload.nin ? 1 : null,
      now, customer.id,
    ).run()
  } else {
    await env.DB.prepare(`
      INSERT INTO customer_kyc_records (customer_id, bvn_last4, bvn_fingerprint, bvn_status, nin_last4, nin_fingerprint, nin_status, overall_status, metadata, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).bind(
      customer.id,
      payload.bvn ? String(payload.bvn).slice(-4) : null, bvnFingerprint, payload.bvn ? 'pending_provider' : 'not_started',
      payload.nin ? String(payload.nin).slice(-4) : null, ninFingerprint, payload.nin ? 'pending_provider' : 'not_started',
      JSON.stringify({ identity_mode: 'staging', submitted_at: now }), now, now,
    ).run()
  }

  await env.DB.prepare("UPDATE customers SET kyc_status = 'pending', updated_at = ? WHERE id = ?").bind(now, customer.id).run()
  await audit(env, request, session.user_id, 'kyc.identity_submitted', 'Identity details submitted', { bvn: Boolean(payload.bvn), nin: Boolean(payload.nin) })

  return json({
    message: 'Identity details received. No live BVN/NIN lookup was performed in staging.',
    data: { customer_kyc_status: 'pending', record: maskedKyc(await kycForCustomer(env, customer.id)) },
  }, 202, request)
}

function maskedKyc(record: any): Record<string, unknown> {
  if (!record) return {}
  return {
    id: record.id,
    customer_id: record.customer_id,
    bvn_last4: record.bvn_last4,
    nin_last4: record.nin_last4,
    bvn_status: record.bvn_status,
    nin_status: record.nin_status,
    liveness_status: record.liveness_status,
    address_status: record.address_status,
    document_status: record.document_status,
    overall_status: record.overall_status,
    verified_at: record.verified_at,
    face_captured_at: record.face_captured_at,
    updated_at: record.updated_at,
  }
}
