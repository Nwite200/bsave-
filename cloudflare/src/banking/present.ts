export function toKobo(value: unknown): number {
  const raw = String(value ?? '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error('Enter a valid amount with at most 2 decimal places.')
  const [whole, fraction = ''] = raw.split('.')
  const kobo = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(kobo) || kobo <= 0) throw new Error('Amount must be greater than zero.')
  return kobo
}

export function toNaira(kobo: number): string {
  const value = BigInt(Math.trunc(kobo))
  const negative = value < 0n
  const absolute = negative ? -value : value
  const whole = absolute / 100n
  const fraction = (absolute % 100n).toString().padStart(2, '0')
  return `${negative ? '-' : ''}${whole}.${fraction}`
}

export function reference(prefix = 'SBT'): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return `${prefix}-${date}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
}

function decimal(value: unknown): string {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(2) : '0.00'
}

export function presentAccount(account: any): Record<string, unknown> {
  return {
    id: account.id,
    reference: account.reference,
    account_number: account.account_number,
    account_name: account.account_name,
    currency: account.currency,
    ledger_balance: decimal(account.ledger_balance),
    available_balance: decimal(account.available_balance),
    status: account.status,
    is_sandbox: Boolean(account.is_sandbox),
    tier: account.tier,
    per_transaction_limit: decimal(account.per_transaction_limit),
    daily_out_limit: decimal(account.daily_out_limit),
    monthly_out_limit: decimal(account.monthly_out_limit),
    created_at: account.created_at,
  }
}

const LOAN_MONEY = [
  'principal', 'interest_amount', 'insurance_amount', 'annual_charge_amount', 'total_repayment',
  'security_deposit_amount', 'monthly_instalment', 'amount_disbursed', 'total_paid', 'outstanding_balance', 'net_disbursement',
]

const SCHEDULE_MONEY = ['principal_due', 'interest_due', 'insurance_due', 'annual_charge_due', 'total_due', 'amount_paid']

function parseJson(value: unknown): any {
  if (!value || typeof value !== 'string') return value ?? null
  try { return JSON.parse(value) } catch { return null }
}

export function presentLoan(loan: any): Record<string, unknown> {
  if (!loan) return {}
  const copy: Record<string, unknown> = { ...loan, pricing_snapshot: parseJson(loan.pricing_snapshot) }
  for (const field of LOAN_MONEY) if (copy[field] !== undefined && copy[field] !== null) copy[field] = decimal(copy[field])
  return copy
}

export function presentSchedule(row: any): Record<string, unknown> {
  if (!row) return {}
  const copy: Record<string, unknown> = { ...row }
  for (const field of SCHEDULE_MONEY) if (copy[field] !== undefined && copy[field] !== null) copy[field] = decimal(copy[field])
  return copy
}

export function presentApplication(row: any): Record<string, unknown> {
  if (!row) return {}
  const copy: Record<string, unknown> = {
    ...row, pricing_snapshot: parseJson(row.pricing_snapshot), metadata: parseJson(row.metadata),
  }
  for (const field of LOAN_MONEY) if (copy[field] !== undefined && copy[field] !== null) copy[field] = decimal(copy[field])
  return copy
}

export function presentPayment(row: any): Record<string, unknown> {
  if (!row) return {}
  return { ...row, amount: decimal(row.amount), metadata: parseJson(row.metadata) }
}

export function presentTransaction(transaction: any): Record<string, unknown> {
  return {
    id: transaction.id,
    reference: transaction.reference,
    type: transaction.type,
    direction: transaction.direction,
    amount: decimal(transaction.amount),
    fee: decimal(transaction.fee),
    balance_after: decimal(transaction.balance_after),
    status: transaction.status,
    counterparty_name: transaction.counterparty_name,
    counterparty_account_number: transaction.counterparty_account_number,
    narration: transaction.narration,
    metadata: transaction.metadata ? (typeof transaction.metadata === 'string' ? JSON.parse(transaction.metadata) : transaction.metadata) : null,
    created_at: transaction.created_at,
  }
}
