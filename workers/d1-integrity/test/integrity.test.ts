import { beforeEach, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { RepaymentConflict, repay, reversePayment, settlementQuote } from '../src/finance'

const now = '2026-12-07T00:00:00.000Z'

async function clean(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reversal_expectations'),
    env.DB.prepare('DELETE FROM repayment_expectations'),
    env.DB.prepare('DELETE FROM repayment_allocations'),
    env.DB.prepare('DELETE FROM ledger_entries'),
    env.DB.prepare('DELETE FROM ledger_transactions'),
    env.DB.prepare('DELETE FROM loan_transactions'),
    env.DB.prepare('DELETE FROM payment_records'),
    env.DB.prepare('DELETE FROM loan_schedules'),
    env.DB.prepare('DELETE FROM loans'),
  ])
}

async function seedLoan(options: {
  id?: number
  reference?: string
  principalKobo?: number
  totalKobo?: number
  components?: { principal: number; interest: number; insurance: number; annual: number }
} = {}): Promise<{ id: number; version: number }> {
  const id = options.id ?? 1
  const principal = options.principalKobo ?? 10_000
  const total = options.totalKobo ?? 12_000
  const components = options.components ?? { principal: 10_000, interest: 1_000, insurance: 500, annual: 500 }
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO loans (id, reference, principal_kobo, total_repayment_kobo, outstanding_kobo, status, version, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', 0, ?)`
    ).bind(id, options.reference ?? `LOAN-${id}`, principal, total, total, now),
    env.DB.prepare(
      `INSERT INTO loan_schedules
       (loan_id, installment_no, principal_due_kobo, interest_due_kobo, insurance_due_kobo, annual_charge_due_kobo, total_due_kobo, amount_paid_kobo, status)
       VALUES (?, 1, ?, ?, ?, ?, ?, 0, 'pending')`
    ).bind(id, components.principal, components.interest, components.insurance, components.annual, total),
  ])
  const loan = await env.DB.prepare('SELECT version FROM loans WHERE id = ?').bind(id).first<{ version: number }>()
  return { id, version: loan?.version ?? 0 }
}

beforeEach(async () => {
  await clean()
})

describe('D1 financial integrity', () => {
  it('rolls back an entire batch when a later statement fails', async () => {
    await expect(env.DB.batch([
      env.DB.prepare(
        `INSERT INTO loans (id, reference, principal_kobo, total_repayment_kobo, outstanding_kobo, status, version, created_at)
         VALUES (99, 'ROLLBACK-1', 1000, 1200, 1200, 'active', 0, ?)`
      ).bind(now),
      env.DB.prepare(
        `INSERT INTO loan_schedules
         (loan_id, installment_no, principal_due_kobo, interest_due_kobo, insurance_due_kobo, annual_charge_due_kobo, total_due_kobo)
         VALUES (99, 1, 1000, 200, 0, 0, -1)`
      ),
    ])).rejects.toThrow()

    const loans = await env.DB.prepare('SELECT COUNT(*) AS count FROM loans').first<{ count: number }>()
    expect(loans?.count).toBe(0)
  })

  it('enforces foreign keys, checks and unique references', async () => {
    await expect(env.DB.prepare(
      `INSERT INTO loan_schedules
       (loan_id, installment_no, principal_due_kobo, interest_due_kobo, insurance_due_kobo, annual_charge_due_kobo, total_due_kobo)
       VALUES (9999, 1, 100, 0, 0, 0, 100)`
    ).run()).rejects.toThrow()

    await expect(env.DB.prepare(
      `INSERT INTO loans (id, reference, principal_kobo, total_repayment_kobo, outstanding_kobo, status, version, created_at)
       VALUES (100, 'BAD-AMOUNT', 0, 100, 100, 'active', 0, ?)`
    ).bind(now).run()).rejects.toThrow()

    await seedLoan({ id: 1, reference: 'UNIQUE-1' })
    await expect(env.DB.prepare(
      `INSERT INTO loans (id, reference, principal_kobo, total_repayment_kobo, outstanding_kobo, status, version, created_at)
       VALUES (2, 'UNIQUE-1', 1000, 1200, 1200, 'active', 0, ?)`
    ).bind(now).run()).rejects.toThrow()
  })

  it('records a repayment atomically with a balanced posted ledger', async () => {
    await seedLoan({ totalKobo: 12_000, components: { principal: 10_000, interest: 1_000, insurance: 500, annual: 500 } })
    const result = await repay(env.DB, { loanId: 1, amountKobo: 4_000, idempotencyKey: 'repay-1' })
    expect(result.wasExisting).toBe(false)
    expect(result.payment.status).toBe('posted')

    const loan = await env.DB.prepare('SELECT total_paid_kobo, outstanding_kobo, status, version FROM loans WHERE id = 1').first<{ total_paid_kobo: number; outstanding_kobo: number; status: string; version: number }>()
    expect(loan).toMatchObject({ total_paid_kobo: 4_000, outstanding_kobo: 8_000, status: 'active', version: 1 })

    const schedule = await env.DB.prepare('SELECT amount_paid_kobo, status FROM loan_schedules WHERE loan_id = 1').first<{ amount_paid_kobo: number; status: string }>()
    expect(schedule).toMatchObject({ amount_paid_kobo: 4_000, status: 'partial' })

    const ledger = await env.DB.prepare(
      `SELECT lt.status,
              (SELECT COALESCE(SUM(debit_kobo),0) FROM ledger_entries WHERE ledger_transaction_id = lt.id) AS debit,
              (SELECT COALESCE(SUM(credit_kobo),0) FROM ledger_entries WHERE ledger_transaction_id = lt.id) AS credit
       FROM ledger_transactions lt WHERE source_payment_id = ?`
    ).bind(result.payment.id).first<{ status: string; debit: number; credit: number }>()
    expect(ledger).toMatchObject({ status: 'posted', debit: 4_000, credit: 4_000 })
  })

  it('treats repeated idempotency keys as one financial posting', async () => {
    await seedLoan()
    const results = await Promise.all([
      repay(env.DB, { loanId: 1, amountKobo: 4_000, idempotencyKey: 'same-key' }),
      repay(env.DB, { loanId: 1, amountKobo: 4_000, idempotencyKey: 'same-key' }),
    ])
    expect(results.filter((result) => !result.wasExisting)).toHaveLength(1)

    const payments = await env.DB.prepare("SELECT COUNT(*) AS count FROM payment_records WHERE idempotency_key = 'same-key'").first<{ count: number }>()
    const loan = await env.DB.prepare('SELECT total_paid_kobo, outstanding_kobo FROM loans WHERE id = 1').first<{ total_paid_kobo: number; outstanding_kobo: number }>()
    const ledgers = await env.DB.prepare('SELECT COUNT(*) AS count FROM ledger_transactions').first<{ count: number }>()
    expect(payments?.count).toBe(1)
    expect(loan).toMatchObject({ total_paid_kobo: 4_000, outstanding_kobo: 8_000 })
    expect(ledgers?.count).toBe(1)
  })

  it('rejects a stale concurrent repayment and posts only one', async () => {
    const loan = await seedLoan({ totalKobo: 12_000, components: { principal: 10_000, interest: 1_000, insurance: 500, annual: 500 } })
    const settled = await Promise.allSettled([
      repay(env.DB, { loanId: 1, amountKobo: 4_000, idempotencyKey: 'concurrent-a', expectedLoanVersion: loan.version }),
      repay(env.DB, { loanId: 1, amountKobo: 4_000, idempotencyKey: 'concurrent-b', expectedLoanVersion: loan.version }),
    ])
    expect(settled.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(settled.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const rejected = settled.find((result) => result.status === 'rejected')
    const reason = rejected && rejected.status === 'rejected' ? rejected.reason : null
    expect(reason).toBeInstanceOf(RepaymentConflict)
    // Guard failures must never surface raw SQLite/CHECK internals to callers.
    expect(String((reason as Error).message)).not.toMatch(/SQLITE|CHECK|constraint/i)

    const payments = await env.DB.prepare('SELECT COUNT(*) AS count FROM payment_records').first<{ count: number }>()
    const current = await env.DB.prepare('SELECT total_paid_kobo, outstanding_kobo FROM loans WHERE id = 1').first<{ total_paid_kobo: number; outstanding_kobo: number }>()
    expect(payments?.count).toBe(1)
    expect(current).toMatchObject({ total_paid_kobo: 4_000, outstanding_kobo: 8_000 })
  })

  it('supports partial and full repayment and completes the loan', async () => {
    await seedLoan({ totalKobo: 12_000, components: { principal: 10_000, interest: 1_000, insurance: 500, annual: 500 } })
    await repay(env.DB, { loanId: 1, amountKobo: 5_000, idempotencyKey: 'partial' })
    let loan = await env.DB.prepare('SELECT total_paid_kobo, outstanding_kobo, status FROM loans WHERE id = 1').first<{ total_paid_kobo: number; outstanding_kobo: number; status: string }>()
    expect(loan).toMatchObject({ total_paid_kobo: 5_000, outstanding_kobo: 7_000, status: 'active' })

    const final = await repay(env.DB, { loanId: 1, amountKobo: 7_000, idempotencyKey: 'final' })
    loan = await env.DB.prepare('SELECT total_paid_kobo, outstanding_kobo, status FROM loans WHERE id = 1').first<{ total_paid_kobo: number; outstanding_kobo: number; status: string }>()
    const schedule = await env.DB.prepare('SELECT amount_paid_kobo, status FROM loan_schedules WHERE loan_id = 1').first<{ amount_paid_kobo: number; status: string }>()
    expect(loan).toMatchObject({ total_paid_kobo: 12_000, outstanding_kobo: 0, status: 'completed' })
    expect(schedule).toMatchObject({ amount_paid_kobo: 12_000, status: 'paid' })
    expect(final.payment.status).toBe('posted')
  })

  it('computes early-settlement rebate in integer kobo', () => {
    const quote = settlementQuote([
      {
        id: 1, loan_id: 1, installment_no: 1,
        principal_due_kobo: 10_000_000, interest_due_kobo: 3_600_000,
        insurance_due_kobo: 500_000, annual_charge_due_kobo: 250_000,
        total_due_kobo: 14_350_000, amount_paid_kobo: 0, status: 'pending',
      },
    ], 5_000)
    expect(quote).toEqual({
      principalKobo: 10_000_000,
      interestKobo: 1_800_000,
      insuranceKobo: 250_000,
      annualChargeKobo: 125_000,
      totalKobo: 12_175_000,
    })
  })

  it('posts a balanced compensating reversal without mutating original entries', async () => {
    await seedLoan()
    const { payment } = await repay(env.DB, { loanId: 1, amountKobo: 4_000, idempotencyKey: 'reverse-me' })
    const original = await env.DB.prepare(
      'SELECT account_code, debit_kobo, credit_kobo FROM ledger_entries WHERE ledger_transaction_id = (SELECT id FROM ledger_transactions WHERE source_payment_id = ?) ORDER BY id'
    ).bind(payment.id).all<{ account_code: string; debit_kobo: number; credit_kobo: number }>()

    await reversePayment(env.DB, payment.id, 'test reversal')
    const reversed = await env.DB.prepare('SELECT status FROM payment_records WHERE id = ?').bind(payment.id).first<{ status: string }>()
    const reversal = await env.DB.prepare(
      "SELECT lt.status, (SELECT COALESCE(SUM(debit_kobo),0) FROM ledger_entries WHERE ledger_transaction_id=lt.id) AS debit, (SELECT COALESCE(SUM(credit_kobo),0) FROM ledger_entries WHERE ledger_transaction_id=lt.id) AS credit FROM ledger_transactions lt WHERE lt.type='reversal'"
    ).first<{ status: string; debit: number; credit: number }>()
    const originalAfter = await env.DB.prepare(
      'SELECT account_code, debit_kobo, credit_kobo FROM ledger_entries WHERE ledger_transaction_id = (SELECT id FROM ledger_transactions WHERE source_payment_id = ?) ORDER BY id'
    ).bind(payment.id).all<{ account_code: string; debit_kobo: number; credit_kobo: number }>()
    const loanAfter = await env.DB.prepare('SELECT total_paid_kobo, outstanding_kobo, status FROM loans WHERE id = 1').first<{ total_paid_kobo: number; outstanding_kobo: number; status: string }>()
    const scheduleAfter = await env.DB.prepare('SELECT amount_paid_kobo, status FROM loan_schedules WHERE loan_id = 1').first<{ amount_paid_kobo: number; status: string }>()

    expect(reversed?.status).toBe('reversed')
    expect(reversal).toMatchObject({ status: 'posted', debit: 4_000, credit: 4_000 })
    expect(originalAfter.results).toEqual(original.results)
    expect(loanAfter).toMatchObject({ total_paid_kobo: 0, outstanding_kobo: 12_000, status: 'active' })
    expect(scheduleAfter).toMatchObject({ amount_paid_kobo: 0, status: 'pending' })
    await expect(reversePayment(env.DB, payment.id, 'duplicate')).rejects.toBeInstanceOf(RepaymentConflict)
  })

  it('rejects an unbalanced ledger transaction at finalisation', async () => {
    await seedLoan()
    await expect(env.DB.batch([
      env.DB.prepare(
        `INSERT INTO ledger_transactions (reference, idempotency_key, type, amount_kobo, status, created_at)
         VALUES ('UNBALANCED-1', 'unbalanced-1', 'repayment', 100, 'pending', ?)`
      ).bind(now),
      env.DB.prepare(
        `INSERT INTO ledger_entries (ledger_transaction_id, account_code, debit_kobo, credit_kobo)
         SELECT id, '1000', 100, 0 FROM ledger_transactions WHERE reference = 'UNBALANCED-1'`
      ),
      env.DB.prepare("UPDATE ledger_transactions SET status = 'posted' WHERE reference = 'UNBALANCED-1'"),
    ])).rejects.toThrow()
    const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM ledger_transactions WHERE reference = 'UNBALANCED-1'").first<{ count: number }>()
    expect(count?.count).toBe(0)
  })

  it('handles a small concurrent workload without lost postings', async () => {
    const loans = 30
    for (let i = 1; i <= loans; i += 1) {
      await seedLoan({ id: i, reference: `PERF-${i}`, totalKobo: 12_000, components: { principal: 10_000, interest: 1_000, insurance: 500, annual: 500 } })
    }
    const started = performance.now()
    await Promise.all(Array.from({ length: loans }, (_, index) => repay(env.DB, {
      loanId: index + 1,
      amountKobo: 1_000,
      idempotencyKey: `perf-${index + 1}`,
    })))
    const elapsed = performance.now() - started
    console.info(`D1 prototype performance: ${loans} concurrent repayments in ${elapsed.toFixed(0)}ms`)
    const payments = await env.DB.prepare('SELECT COUNT(*) AS count FROM payment_records').first<{ count: number }>()
    expect(payments?.count).toBe(loans)
    expect(elapsed).toBeLessThan(15_000)
  })
})
