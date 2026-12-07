import { repay, reversePayment, RepaymentConflict } from './finance'

export interface Env {
  DB: D1Database
  PROBE_TOKEN?: string
}

const PROBE_LOAN_ID = 9100

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

function authorised(request: Request, env: Env): boolean {
  if (!env.PROBE_TOKEN) return false
  const header = request.headers.get('authorization') ?? ''
  return header === `Bearer ${env.PROBE_TOKEN}`
}

async function resetFixture(db: D1Database, loanId: number): Promise<void> {
  await db.batch([
    db.prepare(
      `DELETE FROM reversal_expectations WHERE payment_record_id IN (SELECT id FROM payment_records WHERE loan_id = ?)`,
    ).bind(loanId),
    db.prepare(
      `DELETE FROM repayment_expectations WHERE payment_record_id IN (SELECT id FROM payment_records WHERE loan_id = ?)`,
    ).bind(loanId),
    db.prepare(
      `DELETE FROM repayment_allocations WHERE payment_record_id IN (SELECT id FROM payment_records WHERE loan_id = ?)`,
    ).bind(loanId),
    db.prepare(
      `DELETE FROM ledger_entries WHERE ledger_transaction_id IN (
         SELECT id FROM ledger_transactions
         WHERE source_payment_id IN (SELECT id FROM payment_records WHERE loan_id = ?)
       )`,
    ).bind(loanId),
    db.prepare(
      `DELETE FROM ledger_transactions WHERE source_payment_id IN (SELECT id FROM payment_records WHERE loan_id = ?)`,
    ).bind(loanId),
    db.prepare('DELETE FROM loan_transactions WHERE loan_id = ?').bind(loanId),
    db.prepare('DELETE FROM payment_records WHERE loan_id = ?').bind(loanId),
    db.prepare('DELETE FROM loan_schedules WHERE loan_id = ?').bind(loanId),
    db.prepare('DELETE FROM loans WHERE id = ?').bind(loanId),
    db.prepare(
      `INSERT INTO loans
       (id, reference, principal_kobo, total_repayment_kobo, total_paid_kobo, outstanding_kobo, status, version, created_at)
       VALUES (?, ?, 10000, 12000, 0, 12000, 'active', 0, ?)`,
    ).bind(loanId, `REMOTE-${loanId}`, new Date().toISOString()),
    db.prepare(
      `INSERT INTO loan_schedules
       (loan_id, installment_no, principal_due_kobo, interest_due_kobo, insurance_due_kobo,
        annual_charge_due_kobo, total_due_kobo, amount_paid_kobo, status)
       VALUES (?, 1, 10000, 1000, 500, 500, 12000, 0, 'pending')`,
    ).bind(loanId),
  ])
}

async function state(db: D1Database, loanId: number): Promise<Record<string, unknown>> {
  const loan = await db.prepare('SELECT * FROM loans WHERE id = ?').bind(loanId).first()
  const schedules = await db
    .prepare('SELECT id, installment_no, total_due_kobo, amount_paid_kobo, status FROM loan_schedules WHERE loan_id = ? ORDER BY installment_no')
    .bind(loanId)
    .all()
  const payments = await db
    .prepare('SELECT id, reference, idempotency_key, amount_kobo, status FROM payment_records WHERE loan_id = ? ORDER BY id')
    .bind(loanId)
    .all()
  const ledger = await db
    .prepare(
      `SELECT
         COUNT(*) AS transactions,
         COALESCE(SUM(CASE WHEN status = 'posted' THEN amount_kobo ELSE 0 END), 0) AS posted_amount_kobo
       FROM ledger_transactions
       WHERE source_payment_id IN (SELECT id FROM payment_records WHERE loan_id = ?)`,
    )
    .bind(loanId)
    .first()
  const imbalance = await db
    .prepare(
      `SELECT
         COALESCE(SUM(debit_kobo), 0) - COALESCE(SUM(credit_kobo), 0) AS imbalance_kobo
       FROM ledger_entries
       WHERE ledger_transaction_id IN (
         SELECT id FROM ledger_transactions
         WHERE source_payment_id IN (SELECT id FROM payment_records WHERE loan_id = ?)
       )`,
    )
    .bind(loanId)
    .first()
  return {
    loan,
    schedules: schedules.results ?? [],
    payments: payments.results ?? [],
    ledger,
    imbalance,
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/' || url.pathname === '/health') {
      return json({ status: 'prototype-only', financialApi: false, d1Approved: false })
    }

    if (!authorised(request, env)) {
      return json({ error: 'unauthorised' }, 401)
    }

    try {
      if (url.pathname === '/probe/state' && request.method === 'GET') {
        return json(await state(env.DB, Number(url.searchParams.get('loanId') ?? PROBE_LOAN_ID)))
      }

      if (url.pathname === '/probe/reset' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { loanId?: number }
        const loanId = Number(body.loanId ?? PROBE_LOAN_ID)
        await resetFixture(env.DB, loanId)
        return json({ reset: true, loanId })
      }

      if (url.pathname === '/probe/repay' && request.method === 'POST') {
        const body = (await request.json()) as {
          loanId?: number
          amountKobo: number
          idempotencyKey: string
          expectedLoanVersion?: number
        }
        const result = await repay(env.DB, {
          loanId: Number(body.loanId ?? PROBE_LOAN_ID),
          amountKobo: Number(body.amountKobo),
          idempotencyKey: String(body.idempotencyKey),
          expectedLoanVersion: body.expectedLoanVersion,
        })
        return json({ ok: true, wasExisting: result.wasExisting, payment: result.payment })
      }

      if (url.pathname === '/probe/reverse' && request.method === 'POST') {
        const body = (await request.json()) as { paymentId: number; reason?: string }
        await reversePayment(env.DB, Number(body.paymentId), body.reason ?? 'probe')
        return json({ ok: true, paymentId: body.paymentId })
      }

      return json({ error: 'not found' }, 404)
    } catch (error) {
      if (error instanceof RepaymentConflict) {
        return json({ ok: false, conflict: true, message: error.message }, 409)
      }
      return json({ ok: false, message: error instanceof Error ? error.message : String(error) }, 400)
    }
  },
}
