import type { Env } from '../http'

export interface UserRow {
  id: number
  name: string
  email: string
  phone?: string | null
  password: string
  status: string
  role_id?: number | null
  branch_id?: number | null
  email_verified_at?: string | null
  phone_verified_at?: string | null
  two_factor_enabled?: number
  created_at?: string | null
}

export async function findUserByEmail(env: Env, email: string): Promise<UserRow | null> {
  return env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email.toLowerCase()).first() as Promise<UserRow | null>
}

export async function loadUser(env: Env, userId: number): Promise<any | null> {
  const user: any = await env.DB.prepare(`
    SELECT u.*, r.id AS role_id_join, r.slug AS role_slug, r.name AS role_name,
      b.id AS branch_id_join, b.name AS branch_name, b.code AS branch_code,
      c.id AS customer_id, c.reference AS customer_reference, TRIM(c.first_name || ' ' || COALESCE(c.middle_name || ' ', '') || c.last_name) AS customer_full_name,
      c.phone AS customer_phone, c.kyc_status AS customer_kyc_status,
      c.phone_verified_at AS customer_phone_verified_at, c.onboarding_step AS customer_onboarding_step
    FROM users u
    LEFT JOIN roles r ON r.id = u.role_id
    LEFT JOIN branches b ON b.id = u.branch_id
    LEFT JOIN customers c ON c.user_id = u.id
    WHERE u.id = ?
  `).bind(userId).first()
  if (!user) return null

  const permissions = await permissionsForRole(env, user.role_id, user.role_slug)
  return { ...user, permissions }
}

export async function permissionsForRole(env: Env, roleId: number | null, roleSlug: string | null): Promise<string[]> {
  if (!roleId) return []
  if (roleSlug === 'super_admin') {
    const rows = await env.DB.prepare('SELECT slug FROM permissions ORDER BY slug').all()
    return (rows.results ?? []).map((row: any) => String(row.slug))
  }
  const rows = await env.DB.prepare(`
    SELECT p.slug FROM permissions p
    JOIN permission_role pr ON pr.permission_id = p.id
    WHERE pr.role_id = ?
    ORDER BY p.slug
  `).bind(roleId).all()
  return (rows.results ?? []).map((row: any) => String(row.slug))
}

export function userPayload(user: any): Record<string, unknown> {
  const isCustomer = user.role_slug === 'customer'
  const isAdmin = !isCustomer && (user.permissions ?? []).includes('dashboard.view')
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    email_verified_at: user.email_verified_at,
    two_factor_enabled: Boolean(user.two_factor_enabled),
    role: user.role_slug ? { id: user.role_id, slug: user.role_slug, name: user.role_name } : null,
    permissions: user.permissions ?? [],
    is_admin: isAdmin,
    branch: user.branch_id_join ? { id: user.branch_id_join, name: user.branch_name, code: user.branch_code } : null,
    customer: user.customer_id ? {
      id: user.customer_id,
      reference: user.customer_reference,
      full_name: user.customer_full_name,
      phone: user.customer_phone,
      kyc_status: user.customer_kyc_status,
      phone_verified_at: user.customer_phone_verified_at,
      onboarding_step: user.customer_onboarding_step,
    } : null,
    created_at: user.created_at,
  }
}

export function isAdminUser(user: any): boolean {
  return Boolean(user && user.role_slug !== 'customer' && (user.permissions ?? []).includes('dashboard.view'))
}

export function isCustomerUser(user: any): boolean {
  return Boolean(user && user.role_slug === 'customer' && user.customer_id)
}

export async function customerForUser(env: Env, userId: number): Promise<any | null> {
  return env.DB.prepare('SELECT * FROM customers WHERE user_id = ?').bind(userId).first()
}

export async function kycForCustomer(env: Env, customerId: number): Promise<any | null> {
  return env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(customerId).first()
}

export async function documentsForCustomer(env: Env, customerId: number): Promise<any[]> {
  const rows = await env.DB.prepare(
    'SELECT id, type, title, original_name, mime_type, size, status, created_at FROM customer_documents WHERE customer_id = ? ORDER BY id DESC',
  ).bind(customerId).all()
  return rows.results ?? []
}

export function customerPayload(customer: any): Record<string, unknown> {
  if (!customer) return {}
  return {
    id: customer.id,
    user_id: customer.user_id,
    branch_id: customer.branch_id,
    reference: customer.reference,
    first_name: customer.first_name,
    middle_name: customer.middle_name,
    last_name: customer.last_name,
    full_name: [customer.first_name, customer.middle_name, customer.last_name].filter(Boolean).join(' '),
    date_of_birth: customer.date_of_birth,
    gender: customer.gender,
    marital_status: customer.marital_status,
    phone: customer.phone,
    email: customer.email,
    employment_type: customer.employment_type,
    employer_name: customer.employer_name,
    job_title: customer.job_title,
    employment_started_on: customer.employment_started_on,
    monthly_income: customer.monthly_income,
    other_monthly_income: customer.other_monthly_income,
    business_name: customer.business_name,
    business_registration_number: customer.business_registration_number,
    business_sector: customer.business_sector,
    business_address: customer.business_address,
    kyc_status: customer.kyc_status,
    credit_score: customer.credit_score,
    onboarding_step: customer.onboarding_step,
    next_of_kin_name: customer.next_of_kin_name,
    next_of_kin_phone: customer.next_of_kin_phone,
    next_of_kin_relationship: customer.next_of_kin_relationship,
    phone_verified_at: customer.phone_verified_at,
    created_at: customer.created_at,
    updated_at: customer.updated_at,
  }
}
