export interface LoanRow {
  id: number
  reference: string
  principal_kobo: number
  total_repayment_kobo: number
  total_paid_kobo: number
  outstanding_kobo: number
  status: 'active' | 'completed' | 'reversed'
  version: number
}

export interface ScheduleRow {
  id: number
  loan_id: number
  installment_no: number
  principal_due_kobo: number
  interest_due_kobo: number
  insurance_due_kobo: number
  annual_charge_due_kobo: number
  total_due_kobo: number
  amount_paid_kobo: number
  status: string
}

export interface PaymentRow {
  id: number
  loan_id: number
  reference: string
  idempotency_key: string
  amount_kobo: number
  expected_loan_version: number
  status: 'pending' | 'posted' | 'reversed'
}

export interface RepayInput {
  loanId: number
  amountKobo: number
  idempotencyKey: string
  paymentReference?: string
  expectedLoanVersion?: number
}

export class RepaymentConflict extends Error {}

const componentOrder = ['interest', 'insurance', 'annual_charge', 'principal'] as const
type Component = (typeof componentOrder)[number]

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive safe integer in kobo.`)
  }
}

function allocateSchedule(schedule: ScheduleRow, amountKobo: number): { allocations: Record<Component, number>; total: number } {
  const allocations: Record<Component, number> = { principal: 0, interest: 0, insurance: 0, annual_charge: 0 }
  let remaining = amountKobo
  let paidCursor = schedule.amount_paid_kobo

  for (const component of componentOrder) {
    const due = component === 'principal'
      ? schedule.principal_due_kobo
      : component === 'interest'
        ? schedule.interest_due_kobo
        : component === 'insurance'
          ? schedule.insurance_due_kobo
          : schedule.annual_charge_due_kobo

    if (paidCursor >= due) {
      paidCursor -= due
      continue
    }

    const available = due - paidCursor
    paidCursor = 0
    const apply = Math.min(remaining, available)
    allocations[component] = apply
    remaining -= apply
  }

  const total = allocations.principal + allocations.interest + allocations.insurance + allocations.annual_charge
  return { allocations, total }
}

export async function findPayment(db: D1Database, idempotencyKey: string): Promise<PaymentRow | null> {
  return db.prepare('SELECT * FROM payment_records WHERE idempotency_key = ?').bind(idempotencyKey).first<PaymentRow>()
}

export async function repay(db: D1Database, input: RepayInput): Promise<{ payment: PaymentRow; wasExisting: boolean }> {
  assertPositiveInteger(input.amountKobo, 'amountKobo')
  if (!input.idempotencyKey || input.idempotencyKey.length > 120) throw new Error('A valid idempotency key is required.')

  const existing = await findPayment(db, input.idempotencyKey)
  if (existing) return { payment: existing, wasExisting: true }

  const loan = await db.prepare('SELECT * FROM loans WHERE id = ?').bind(input.loanId).first<LoanRow>()
  if (!loan) throw new Error('Loan not found.')
  if (loan.status !== 'active') throw new Error('Only active loans can receive repayments.')
  if (input.amountKobo > loan.outstanding_kobo) throw new Error('Payment exceeds the outstanding balance.')
  if (input.expectedLoanVersion !== undefined && input.expectedLoanVersion !== loan.version) {
    throw new RepaymentConflict('The loan version changed before the batch was built.')
  }

  const rawSchedules = await db.prepare(
    'SELECT * FROM loan_schedules WHERE loan_id = ? AND status IN (\'pending\', \'partial\', \'overdue\') ORDER BY installment_no'
  ).bind(input.loanId).all<ScheduleRow>()
  const rows = rawSchedules.results ?? []
  if (rows.length === 0) throw new Error('No repayable schedules found.')

  const paymentReference = input.paymentReference ?? `PAY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
  const ledgerReference = `LGR-${crypto.randomUUID().slice(0, 10).toUpperCase()}`
  const loanTransactionReference = `LTX-${crypto.randomUUID().slice(0, 10).toUpperCase()}`
  const createdAt = new Date().toISOString()
  const version = loan.version

  let remaining = input.amountKobo
  const scheduleUpdates: Array<{ schedule: ScheduleRow; newPaid: number; status: string }> = []
  const allocations: Array<{ scheduleId: number; component: Component; amount: number }> = []

  for (const schedule of rows) {
    if (remaining <= 0) break
    const due = schedule.total_due_kobo - schedule.amount_paid_kobo
    if (due <= 0) continue
    const apply = Math.min(remaining, due)
    const result = allocateSchedule(schedule, apply)
    if (result.total !== apply) throw new Error('Allocation arithmetic did not reconcile.')
    allocations.push(...Object.entries(result.allocations)
      .filter(([, amount]) => amount > 0)
      .map(([component, amount]) => ({ scheduleId: schedule.id, component: component as Component, amount })))
    const newPaid = schedule.amount_paid_kobo + apply
    scheduleUpdates.push({
      schedule,
      newPaid,
      status: newPaid === schedule.total_due_kobo ? 'paid' : 'partial',
    })
    remaining -= apply
  }

  if (remaining !== 0) throw new Error('The payment could not be fully allocated to schedules.')
  if (scheduleUpdates.length === 0) throw new Error('No schedule updates were produced.')

  const newOutstanding = loan.outstanding_kobo - input.amountKobo
  const nextLoanStatus = newOutstanding === 0 ? 'completed' : 'active'
  const componentTotals: Record<Component, number> = { principal: 0, interest: 0, insurance: 0, annual_charge: 0 }
  for (const allocation of allocations) componentTotals[allocation.component] += allocation.amount
  const ledgerAccountFor: Record<Component, string> = {
    principal: '1100',
    interest: '3000',
    insurance: '3010',
    annual_charge: '3020',
  }

  const statements: D1PreparedStatement[] = [
    db.prepare(
      `UPDATE loans
       SET total_paid_kobo = total_paid_kobo + ?,
           outstanding_kobo = outstanding_kobo - ?,
           status = ?,
           version = version + 1,
           last_operation_key = ?
       WHERE id = ? AND version = ? AND status = 'active' AND outstanding_kobo >= ?`
    ).bind(input.amountKobo, input.amountKobo, nextLoanStatus, input.idempotencyKey, loan.id, version, input.amountKobo),
    db.prepare(
      `INSERT INTO payment_records
       (loan_id, reference, idempotency_key, amount_kobo, expected_loan_version, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    ).bind(loan.id, paymentReference, input.idempotencyKey, input.amountKobo, version, createdAt),
  ]

  // Payment id is resolved from the unique idempotency key with a bound
  // parameter. Never interpolate request values into SQL.
  const paymentIdExpr = '(SELECT id FROM payment_records WHERE idempotency_key = ?)'

  for (const update of scheduleUpdates) {
    statements.push(
      db.prepare(
        `INSERT INTO repayment_expectations
         (payment_record_id, loan_schedule_id, expected_amount_paid_kobo)
         VALUES (${paymentIdExpr}, ?, ?)`
      ).bind(input.idempotencyKey, update.schedule.id, update.newPaid)
    )
    statements.push(
      db.prepare(
        `UPDATE loan_schedules
         SET amount_paid_kobo = ?, status = ?
         WHERE id = ? AND amount_paid_kobo = ?`
      ).bind(update.newPaid, update.status, update.schedule.id, update.schedule.amount_paid_kobo)
    )
  }

  for (const allocation of allocations) {
    statements.push(
      db.prepare(
        `INSERT INTO repayment_allocations
         (payment_record_id, loan_schedule_id, component, amount_kobo)
         VALUES (${paymentIdExpr}, ?, ?, ?)`
      ).bind(input.idempotencyKey, allocation.scheduleId, allocation.component, allocation.amount)
    )
  }

  statements.push(
    db.prepare(
      `INSERT INTO loan_transactions
       (loan_id, reference, idempotency_key, type, amount_kobo, status, created_at)
       VALUES (?, ?, ?, 'repayment', ?, 'posted', ?)`
    ).bind(loan.id, loanTransactionReference, `payment-${input.idempotencyKey}`, input.amountKobo, createdAt),
    db.prepare(
      `INSERT INTO ledger_transactions
       (reference, idempotency_key, type, amount_kobo, status, source_payment_id, created_at)
       VALUES (?, ?, 'repayment', ?, 'pending', ${paymentIdExpr}, ?)`
    ).bind(ledgerReference, `payment-ledger-${input.idempotencyKey}`, input.amountKobo, input.idempotencyKey, createdAt),
    db.prepare(
      `INSERT INTO ledger_entries (ledger_transaction_id, account_code, debit_kobo, credit_kobo)
       SELECT id, '1000', ?, 0 FROM ledger_transactions WHERE reference = ?`
    ).bind(input.amountKobo, ledgerReference)
  )

  for (const [component, amount] of Object.entries(componentTotals) as Array<[Component, number]>) {
    if (amount <= 0) continue
    statements.push(
      db.prepare(
        `INSERT INTO ledger_entries (ledger_transaction_id, account_code, debit_kobo, credit_kobo)
         SELECT id, ?, 0, ? FROM ledger_transactions WHERE reference = ?`
      ).bind(ledgerAccountFor[component], amount, ledgerReference)
    )
  }

  statements.push(
    db.prepare(
      `UPDATE payment_records SET status = 'posted' WHERE id = ${paymentIdExpr} AND status = 'pending'`
    ).bind(input.idempotencyKey),
    db.prepare(
      `UPDATE ledger_transactions SET status = 'posted' WHERE reference = ? AND status = 'pending'`
    ).bind(ledgerReference)
  )

  try {
    await db.batch(statements)
  } catch (error) {
    const raced = await findPayment(db, input.idempotencyKey)
    if (raced) return { payment: raced, wasExisting: true }
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('loan_version_conflict') || message.includes('constraint failed')) {
      // Guard tables intentionally abort the batch with a CHECK failure. Never
      // return SQL internals to the caller.
      throw new RepaymentConflict('The loan changed before the payment could be posted.')
    }
    throw error
  }

  const payment = await findPayment(db, input.idempotencyKey)
  if (!payment) throw new Error('The payment batch committed without a payment record.')
  return { payment, wasExisting: false }
}

export function settlementQuote(schedules: ScheduleRow[], rebateBasisPoints = 5000): {
  principalKobo: number
  interestKobo: number
  insuranceKobo: number
  annualChargeKobo: number
  totalKobo: number
} {
  if (!Number.isSafeInteger(rebateBasisPoints) || rebateBasisPoints < 0 || rebateBasisPoints > 10000) {
    throw new Error('rebateBasisPoints must be between 0 and 10000.')
  }
  const keep = BigInt(10000 - rebateBasisPoints)
  let principal = 0n
  let interest = 0n
  let insurance = 0n
  let annual = 0n

  for (const schedule of schedules) {
    if (schedule.status === 'paid') continue
    const total = BigInt(schedule.total_due_kobo)
    const paid = BigInt(schedule.amount_paid_kobo)
    if (total <= 0n) continue
    const unpaidNumerator = total - paid
    const component = (due: number) => (BigInt(due) * unpaidNumerator + total - 1n) / total
    principal += component(schedule.principal_due_kobo)
    interest += component(schedule.interest_due_kobo)
    insurance += component(schedule.insurance_due_kobo)
    annual += component(schedule.annual_charge_due_kobo)
  }

  const rebate = (value: bigint) => (value * keep + 5000n) / 10000n
  const interestAfter = rebate(interest)
  const insuranceAfter = rebate(insurance)
  const annualAfter = rebate(annual)
  const total = principal + interestAfter + insuranceAfter + annualAfter
  return {
    principalKobo: Number(principal),
    interestKobo: Number(interestAfter),
    insuranceKobo: Number(insuranceAfter),
    annualChargeKobo: Number(annualAfter),
    totalKobo: Number(total),
  }
}

export async function reversePayment(db: D1Database, paymentId: number, reason: string): Promise<void> {
  const payment = await db.prepare('SELECT * FROM payment_records WHERE id = ?').bind(paymentId).first<PaymentRow>()
  if (!payment) throw new Error('Payment not found.')
  if (payment.status === 'reversed') throw new RepaymentConflict('Payment was already reversed.')
  if (payment.status !== 'posted') throw new Error('Only posted payments can be reversed.')

  const loan = await db.prepare('SELECT * FROM loans WHERE id = ?').bind(payment.loan_id).first<LoanRow>()
  if (!loan) throw new Error('Loan not found.')
  const originalLedger = await db.prepare(
    "SELECT * FROM ledger_transactions WHERE source_payment_id = ? AND type = 'repayment' AND status = 'posted'"
  ).bind(paymentId).first<{ id: number; reference: string; amount_kobo: number }>()
  if (!originalLedger) throw new Error('Original ledger transaction not found.')
  const entries = await db.prepare('SELECT account_code, debit_kobo, credit_kobo FROM ledger_entries WHERE ledger_transaction_id = ?')
    .bind(originalLedger.id).all<{ account_code: string; debit_kobo: number; credit_kobo: number }>()
  const allocations = await db.prepare(
    'SELECT loan_schedule_id, amount_kobo FROM repayment_allocations WHERE payment_record_id = ?'
  ).bind(paymentId).all<{ loan_schedule_id: number; amount_kobo: number }>()
  const scheduleRows = await db.prepare(
    'SELECT * FROM loan_schedules WHERE id IN (SELECT loan_schedule_id FROM repayment_allocations WHERE payment_record_id = ?)'
  ).bind(paymentId).all<ScheduleRow>()
  const schedulesById = new Map((scheduleRows.results ?? []).map((row) => [row.id, row]))
  const allocatedBySchedule = new Map<number, number>()
  for (const allocation of allocations.results ?? []) {
    allocatedBySchedule.set(
      allocation.loan_schedule_id,
      (allocatedBySchedule.get(allocation.loan_schedule_id) ?? 0) + allocation.amount_kobo,
    )
  }
  const scheduleReversals = Array.from(allocatedBySchedule.entries()).map(([scheduleId, allocated]) => {
    const schedule = schedulesById.get(scheduleId)
    if (!schedule) throw new Error('Allocated schedule not found.')
    if (schedule.amount_paid_kobo < allocated) throw new Error('Schedule paid amount is inconsistent.')
    return { schedule, allocated, newPaid: schedule.amount_paid_kobo - allocated }
  })
  if (scheduleReversals.length === 0) throw new Error('Payment has no allocations to reverse.')

  const reversalReference = `LGR-REV-${crypto.randomUUID().slice(0, 10).toUpperCase()}`
  const reversalCreatedAt = new Date().toISOString()
  const ledgerKey = `reversal-payment-${paymentId}`
  const loanTxKey = `payment-reversal-${paymentId}`
  const paymentIdParam = paymentId
  const statements: D1PreparedStatement[] = []

  for (const item of scheduleReversals) {
    statements.push(
      db.prepare(
        `INSERT INTO reversal_expectations (payment_record_id, loan_schedule_id, expected_amount_paid_kobo)
         VALUES (?, ?, ?)`
      ).bind(paymentId, item.schedule.id, item.newPaid)
    )
    statements.push(
      db.prepare(
        `UPDATE loan_schedules
         SET amount_paid_kobo = ?, status = CASE WHEN ? = 0 THEN 'pending' ELSE 'partial' END
         WHERE id = ? AND amount_paid_kobo = ?`
      ).bind(item.newPaid, item.newPaid, item.schedule.id, item.schedule.amount_paid_kobo)
    )
  }

  statements.push(
    db.prepare(
      `UPDATE loans
       SET total_paid_kobo = total_paid_kobo - ?,
           outstanding_kobo = outstanding_kobo + ?,
           status = CASE WHEN status = 'completed' THEN 'active' ELSE status END,
           version = version + 1,
           last_operation_key = ?
       WHERE id = ? AND version = ? AND total_paid_kobo >= ?`
    ).bind(payment.amount_kobo, payment.amount_kobo, ledgerKey, loan.id, loan.version, payment.amount_kobo),
    db.prepare(
      `INSERT INTO loan_transactions
       (loan_id, reference, idempotency_key, type, amount_kobo, status, created_at)
       VALUES (?, ?, ?, 'payment_reversal', ?, 'posted', ?)`
    ).bind(payment.loan_id, `LTX-REV-${crypto.randomUUID().slice(0, 10).toUpperCase()}`, loanTxKey, payment.amount_kobo, reversalCreatedAt),
    db.prepare(
      `INSERT INTO ledger_transactions
       (reference, idempotency_key, type, amount_kobo, status, source_payment_id, created_at)
       VALUES (?, ?, 'reversal', ?, 'pending', ?, ?)`
    ).bind(reversalReference, ledgerKey, originalLedger.amount_kobo, paymentId, reversalCreatedAt),
  )

  for (const entry of entries.results ?? []) {
    statements.push(
      db.prepare(
        `INSERT INTO ledger_entries (ledger_transaction_id, account_code, debit_kobo, credit_kobo)
         SELECT id, ?, ?, ? FROM ledger_transactions WHERE reference = ?`
      ).bind(entry.account_code, entry.credit_kobo, entry.debit_kobo, reversalReference)
    )
  }

  statements.push(
    db.prepare(`UPDATE ledger_transactions SET status = 'posted' WHERE reference = ? AND status = 'pending'`).bind(reversalReference),
    db.prepare("UPDATE payment_records SET status = 'reversed' WHERE id = ? AND status = 'posted'").bind(paymentIdParam)
  )

  // Final payment reversal trigger verifies every schedule reached the
  // expected paid amount. The ledger reversal must also balance. Original
  // ledger entries are never mutated.
  try {
    await db.batch(statements)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('UNIQUE constraint failed')) throw new RepaymentConflict('Payment was already reversed.')
    if (message.includes('constraint failed')) {
      throw new RepaymentConflict('The reversal could not be completed because the loan changed.')
    }
    throw error
  }
  void reason
}
