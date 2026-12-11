import type { Env } from '../http'
import { json } from '../http'

export async function verifyKyc(env: Env, request: Request, customerId: string): Promise<Response> {
  const token = request.headers.get('x-staging-token')
  if (!env.STAGING_TOKEN || token !== env.STAGING_TOKEN) return json({ error: 'unauthorized' }, 401, request)

  const customer: any = await env.DB.prepare('SELECT id, reference, kyc_status FROM customers WHERE id = ?').bind(Number(customerId)).first()
  if (!customer) return json({ message: 'Customer not found.' }, 404, request)
  const now = new Date().toISOString()
  await env.DB.prepare("UPDATE customers SET kyc_status = 'verified', updated_at = ? WHERE id = ?").bind(now, customer.id).run()
  const record: any = await env.DB.prepare('SELECT * FROM customer_kyc_records WHERE customer_id = ?').bind(customer.id).first()
  if (record) {
    await env.DB.prepare(`UPDATE customer_kyc_records SET overall_status = 'verified', bvn_status = CASE WHEN bvn_last4 IS NULL THEN bvn_status ELSE 'verified' END,
      nin_status = CASE WHEN nin_last4 IS NULL THEN nin_status ELSE 'verified' END, verified_at = ?, updated_at = ? WHERE id = ?`)
      .bind(now, now, record.id).run()
  }
  return json({ ok: true, customer_id: customer.id, reference: customer.reference, kyc_status: 'verified', staging_only: true }, 200, request)
}
