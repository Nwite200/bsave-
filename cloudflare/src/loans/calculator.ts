import { toNaira } from '../banking/present'

export interface LoanRates {
  monthly_interest_rate: number
  insurance_rate: number
  annual_charge_rate: number
  security_deposit_rate: number
  deposit_withheld_from_principal: boolean
}

const DEFAULT_RATES: LoanRates = {
  monthly_interest_rate: 0.06,
  insurance_rate: 0.05,
  annual_charge_rate: 0.05,
  security_deposit_rate: 0.10,
  deposit_withheld_from_principal: true,
}

function divRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator
}

function bps(rate: number): bigint {
  return BigInt(Math.round(Number(rate) * 10000))
}

function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

export function quoteLoan(principalKobo: number, months: number, rates: LoanRates = DEFAULT_RATES, firstDueDate?: string | null) {
  if (!Number.isSafeInteger(principalKobo) || principalKobo <= 0) throw new Error('Principal must be greater than zero.')
  if (!Number.isInteger(months) || months < 1 || months > 60) throw new Error('Duration must be between 1 and 60 months.')

  const principal = BigInt(principalKobo)
  const duration = BigInt(months)
  const interest = divRound(principal * bps(rates.monthly_interest_rate) * duration, 10000n)
  const insurance = divRound(principal * bps(rates.insurance_rate), 10000n)
  const annual = divRound(principal * bps(rates.annual_charge_rate) * duration, 10000n * 12n)
  const total = principal + interest + insurance + annual
  const deposit = divRound(principal * bps(rates.security_deposit_rate), 10000n)
  const monthly = divRound(total, duration)
  const net = rates.deposit_withheld_from_principal ? principal - deposit : principal

  const start = firstDueDate || addMonths(new Date().toISOString().slice(0, 10), 1)
  const components: Record<string, bigint> = { principal, interest, insurance, annual_charge: annual }
  const rows: Array<Record<string, unknown>> = []
  const allocated: Record<string, bigint> = { principal: 0n, interest: 0n, insurance: 0n, annual_charge: 0n }

  for (let i = 1; i <= months; i++) {
    const row: Record<string, bigint> = { principal: 0n, interest: 0n, insurance: 0n, annual_charge: 0n }
    for (const key of Object.keys(components)) {
      const amount = i === months ? components[key] - allocated[key] : divRound(components[key], duration)
      row[key] = amount
      allocated[key] += amount
    }
    rows.push({
      installment_no: i,
      due_date: addMonths(start, i - 1),
      principal_due: toNaira(Number(row.principal)),
      interest_due: toNaira(Number(row.interest)),
      insurance_due: toNaira(Number(row.insurance)),
      annual_charge_due: toNaira(Number(row.annual_charge)),
      total_due: toNaira(Number(row.principal + row.interest + row.insurance + row.annual_charge)),
      amount_paid: '0.00',
      status: 'pending',
    })
  }

  return {
    principal: toNaira(Number(principal)),
    duration_months: months,
    monthly_interest_rate: rates.monthly_interest_rate,
    insurance_rate: rates.insurance_rate,
    annual_charge_rate: rates.annual_charge_rate,
    security_deposit_rate: rates.security_deposit_rate,
    interest_amount: toNaira(Number(interest)),
    insurance_amount: toNaira(Number(insurance)),
    annual_charge_amount: toNaira(Number(annual)),
    total_cost: toNaira(Number(interest + insurance + annual)),
    total_repayment: toNaira(Number(total)),
    security_deposit_amount: toNaira(Number(deposit)),
    monthly_instalment: toNaira(Number(monthly)),
    final_instalment: rows[rows.length - 1].total_due,
    net_disbursement: toNaira(Number(net)),
    deposit_withheld: rates.deposit_withheld_from_principal,
    total_cash_repayment: toNaira(Number(total + deposit)),
    currency: 'NGN',
    pricing_snapshot: {
      monthly_interest_rate: rates.monthly_interest_rate,
      insurance_rate: rates.insurance_rate,
      annual_charge_rate: rates.annual_charge_rate,
      security_deposit_rate: rates.security_deposit_rate,
      repayment_frequency: 'monthly',
      deposit_withheld_from_principal: rates.deposit_withheld_from_principal,
      captured_at: new Date().toISOString(),
    },
    schedule: rows,
    disclosure: 'Illustration only. Final terms are confirmed in your loan agreement. The refundable security deposit is held separately and is not income.',
  }
}

export function ratesFromProduct(product: any): LoanRates {
  return {
    monthly_interest_rate: Number(product?.monthly_interest_rate ?? DEFAULT_RATES.monthly_interest_rate),
    insurance_rate: Number(product?.insurance_rate ?? DEFAULT_RATES.insurance_rate),
    annual_charge_rate: Number(product?.annual_charge_rate ?? DEFAULT_RATES.annual_charge_rate),
    security_deposit_rate: Number(product?.security_deposit_rate ?? DEFAULT_RATES.security_deposit_rate),
    deposit_withheld_from_principal: true,
  }
}
