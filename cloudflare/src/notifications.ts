import type { Env } from '../http'

export async function notify(env: Env, userId: number, type: string, title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  const now = new Date().toISOString()
  await env.DB.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, data, channel, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'in_app', ?, ?)
  `).bind(crypto.randomUUID(), userId, type.slice(0, 60), title.slice(0, 160), body, data ? JSON.stringify(data) : null, now, now).run()
}

export async function notifyCustomer(env: Env, customerId: number, type: string, title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  const row: any = await env.DB.prepare('SELECT user_id FROM customers WHERE id = ?').bind(customerId).first()
  if (row?.user_id) await notify(env, Number(row.user_id), type, title, body, data)
}

export async function notifyAdmins(env: Env, permission: string, type: string, title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  const rows = await env.DB.prepare(`
    SELECT DISTINCT u.id FROM users u
    JOIN roles r ON r.id = u.role_id
    LEFT JOIN permission_role pr ON pr.role_id = r.id
    LEFT JOIN permissions p ON p.id = pr.permission_id
    WHERE u.status = 'active' AND (r.slug = 'super_admin' OR p.slug = ?)
  `).bind(permission).all()
  for (const row of rows.results ?? []) await notify(env, Number((row as any).id), type, title, body, data)
}
