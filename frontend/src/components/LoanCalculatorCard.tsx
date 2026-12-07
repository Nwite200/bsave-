import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Info, Loader2 } from 'lucide-react'
import { api } from '../lib/api'
import { money, percent } from '../lib/format'
import type { LoanProduct, Quote } from '../types'
import { Badge, Callout, LinkButton } from './UI'
import { usePublicConfig } from '../hooks/usePublicConfig'

export function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

export function useQuote(principal: number, months: number, productId?: number) {
  const debouncedPrincipal = useDebounced(principal, 280)
  const debouncedMonths = useDebounced(months, 280)
  return useQuery({
    queryKey: ['quote', debouncedPrincipal, debouncedMonths, productId],
    queryFn: async () => (await api.get('/public/quote', {
      params: {
        principal: debouncedPrincipal,
        duration_months: debouncedMonths,
        loan_product_id: productId || undefined,
      },
    })).data.data as Quote,
    enabled: debouncedPrincipal >= 1000 && debouncedMonths >= 1,
    staleTime: 30_000,
  })
}

export function LoanCalculatorCard({ initialAmount = 100000, initialMonths = 6, products, full = false, title = 'Loan studio' }: {
  initialAmount?: number
  initialMonths?: number
  products?: LoanProduct[]
  full?: boolean
  title?: string
}) {
  const { data: config } = usePublicConfig()
  const min = config?.limits.min_principal ?? 10000
  const max = Math.min(config?.limits.max_principal ?? 5000000, 5000000)
  const [amount, setAmount] = useState(initialAmount)
  const [months, setMonths] = useState(initialMonths)
  const [productId, setProductId] = useState<number | undefined>(products?.[0]?.id)
  const { data: quote, isFetching, error } = useQuote(amount, months, productId)

  const product = products?.find((item) => item.id === productId)
  const effectiveMax = product ? Math.min(Number(product.max_amount), max) : max
  const effectiveMin = product ? Math.max(Number(product.min_amount), min) : min
  const effectiveMonths = product ? [product.min_duration_months, product.max_duration_months] : [1, 24]

  useEffect(() => {
    if (amount > effectiveMax) setAmount(effectiveMax)
    if (amount < effectiveMin) setAmount(effectiveMin)
  }, [productId, effectiveMax, effectiveMin, amount])

  useEffect(() => {
    if (months < effectiveMonths[0]) setMonths(effectiveMonths[0])
    if (months > effectiveMonths[1]) setMonths(effectiveMonths[1])
  }, [productId, months, effectiveMonths])

  return (
    <div className={full ? 'surface overflow-hidden' : 'overflow-hidden rounded-[1.4rem] border border-white/15 bg-paper shadow-[0_28px_80px_rgba(7,40,25,0.25)]'}>
      <div className="flex items-center justify-between border-b bg-ink px-5 py-4 text-white">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-gold" />
          <p className="text-[11px] font-bold uppercase tracking-[0.14em]">{title}</p>
        </div>
        <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/45">Live pricing engine</span>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6">
          {products && products.length > 0 && (
            <div>
              <label className="label">Loan product</label>
              <div className="grid grid-cols-2 gap-2">
                {products.map((item) => (
                  <button key={item.id} onClick={() => setProductId(item.id)} className={`rounded-lg border px-3 py-2 text-left text-[11px] font-semibold transition ${productId === item.id ? 'border-emerald bg-emerald-soft/60 text-emerald-deep' : 'bg-white text-muted hover:border-emerald/30'}`}>
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-end justify-between">
              <label className="label !mb-0">How much do you need?</label>
              <span className="font-display text-[1.5rem] leading-none tracking-[-0.03em]">{money(amount)}</span>
            </div>
            <input type="range" min={effectiveMin} max={effectiveMax} step={10000} value={amount} onChange={(event) => setAmount(Number(event.target.value))} className="w-full" aria-label="Loan amount" />
            <div className="mt-2 flex justify-between text-[9.5px] text-muted"><span>{money(effectiveMin)}</span><span>{money(effectiveMax)}</span></div>
            <div className="relative mt-3">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-muted">₦</span>
              <input
                type="number"
                value={amount}
                min={effectiveMin}
                max={effectiveMax}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="input !py-2.5 !pl-7 !text-[13px]"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-end justify-between">
              <label className="label !mb-0">For how long?</label>
              <span className="text-[12px] font-bold">{months} months</span>
            </div>
            <input type="range" min={effectiveMonths[0]} max={effectiveMonths[1]} value={months} onChange={(event) => setMonths(Number(event.target.value))} className="w-full" aria-label="Loan duration" />
            <div className="mt-2 flex justify-between text-[9.5px] text-muted"><span>{effectiveMonths[0]} month{effectiveMonths[0] > 1 ? 's' : ''}</span><span>{effectiveMonths[1]} months</span></div>
          </div>

          {full && (
            <Callout tone="warning" title="Transparent, but not final">
              The refundable security deposit is held separately and is not interest. Pricing is illustrative and remains subject to legal and consumer-protection review before live activation.
            </Callout>
          )}
        </div>

        <div className="rounded-xl border bg-cream/60 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted">Estimated monthly</p>
            {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald" />}
          </div>
          <p className="display mt-2 text-[2.3rem] leading-none tracking-[-0.04em]">{quote ? money(quote.monthly_instalment) : '—'}</p>
          <p className="mt-1.5 text-[10px] text-muted">per month · {months} instalments · final adjusted for rounding</p>

          <div className="mt-5 space-y-2.5 border-t pt-4 text-[11px]">
            <Row label="Interest (6% monthly)" value={quote ? money(quote.interest_amount) : '—'} />
            <Row label="Insurance (5% once)" value={quote ? money(quote.insurance_amount) : '—'} />
            <Row label="Annual charge (prorated)" value={quote ? money(quote.annual_charge_amount) : '—'} />
            <Row label="Total repayment" value={quote ? money(quote.total_repayment) : '—'} strong />
            <div className="mt-3 rounded-lg border border-gold/25 bg-gold-soft/60 p-2.5">
              <Row label="Refundable deposit (held separately)" value={quote ? money(quote.security_deposit_amount) : '—'} />
            </div>
          </div>

          {error && <p className="mt-3 text-[10px] text-danger">Enter an amount within the available range.</p>}
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-[9px] text-muted">Net to you if deposit is withheld</span>
            <span className="text-[12px] font-bold">{quote ? money(quote.net_disbursement) : '—'}</span>
          </div>
          {quote && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="green">{percent(Number(quote.pricing_snapshot.monthly_interest_rate) * 100)} / month</Badge>
              <Badge tone="neutral">Simple interest</Badge>
            </div>
          )}
          <LinkButton to="/register" className="mt-4 w-full" variant="dark">Start an application <ArrowRight className="h-3.5 w-3.5" /></LinkButton>
          {full && quote && (
            <p className="mt-2 flex items-start gap-1 text-[9px] leading-4 text-muted"><Info className="mt-0.5 h-3 w-3 shrink-0" /> {quote.disclosure}</p>
          )}
        </div>
      </div>
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex items-center justify-between gap-3"><span className={strong ? 'font-bold text-ink' : 'text-muted'}>{label}</span><span className={strong ? 'font-bold' : 'font-semibold'}>{value}</span></div>
}
