import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check, CheckCircle2, ChevronRight, Droplets, Globe, GraduationCap, LockKeyhole, ReceiptText,
  Search, ShieldCheck, Smartphone, Sparkles, Tv, Wifi, X, Zap,
} from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { money, dateTime } from '../../lib/format'
import type { BillCategory, BillPayment, BillProvider, BillValidation } from '../../types'
import { Badge, Field, PageLoader, Spinner } from '../../components/UI'
import { ReceiptSheet } from '../../components/ReceiptSheet'
import { billReceipt } from '../../lib/receiptData'
import type { ReceiptData } from '../../lib/receipt'

const icons: Record<string, typeof Zap> = {
  zap: Zap,
  smartphone: Smartphone,
  wifi: Wifi,
  tv: Tv,
  globe: Globe,
  droplets: Droplets,
  graduation: GraduationCap,
}

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `bill-${Date.now()}-${Math.random().toString(16).slice(2)}`)

const quickAmounts = [500, 1000, 2000, 5000, 10000, 20000]

export function BillsPage() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const catalog = useQuery({
    queryKey: ['bill-catalog'],
    queryFn: async () => (await api.get('/customer/bills/catalog')).data.data as BillCategory[],
  })
  const history = useQuery({
    queryKey: ['bill-payments'],
    queryFn: async () => (await api.get('/customer/bills/payments')).data.data as BillPayment[],
  })

  const [category, setCategory] = useState(params.get('category') ?? 'electricity')
  const [search, setSearch] = useState('')
  const [provider, setProvider] = useState<BillProvider | null>(null)
  const [identifier, setIdentifier] = useState('')
  const [meterType, setMeterType] = useState<'prepaid' | 'postpaid'>('prepaid')
  const [planCode, setPlanCode] = useState('')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [validation, setValidation] = useState<BillValidation | null>(null)
  const [busy, setBusy] = useState<'validate' | 'pay' | null>(null)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [showAllHistory, setShowAllHistory] = useState(false)

  useEffect(() => {
    const requested = params.get('category')
    if (requested) setCategory(requested)
  }, [params])

  const active = useMemo(() => catalog.data?.find((item) => item.key === category) ?? catalog.data?.[0], [catalog.data, category])
  const providers = useMemo(() => (active?.providers ?? []).filter((item) => {
    const query = search.trim().toLowerCase()
    return !query || item.name.toLowerCase().includes(query) || item.short.toLowerCase().includes(query)
  }), [active, search])
  const selectedPlan = provider?.plans?.find((plan) => plan.code === planCode)
  const payAmount = provider ? (provider.amount_type === 'plan' ? Number(selectedPlan?.amount ?? 0) : Number(amount || 0)) : 0

  const chooseCategory = (key: string) => {
    setCategory(key)
    setSearch('')
    setParams({ category: key }, { replace: true })
  }

  const openProvider = (next: BillProvider) => {
    setProvider(next)
    setIdentifier('')
    setValidation(null)
    setMeterType('prepaid')
    setPlanCode(next.plans?.[0]?.code ?? '')
    setAmount(next.amount_type === 'open' ? String(next.min ?? '') : '')
    setPin('')
    setError('')
  }

  const close = () => {
    if (busy) return
    setProvider(null)
    setError('')
  }

  const changeIdentifier = (value: string) => {
    setIdentifier(value)
    setValidation(null)
    setError('')
  }

  const verify = async () => {
    if (!provider) return
    setBusy('validate')
    setError('')
    setValidation(null)
    try {
      const response = await api.post('/customer/bills/validate', {
        provider_code: provider.code,
        identifier,
        meter_type: provider.meter_types ? meterType : undefined,
      })
      setValidation(response.data.data as BillValidation)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const pay = async () => {
    if (!provider || !validation) return
    setBusy('pay')
    setError('')
    try {
      const response = await api.post('/customer/bills/pay', {
        provider_code: provider.code,
        identifier,
        meter_type: provider.meter_types ? meterType : undefined,
        plan_code: provider.amount_type === 'plan' ? planCode : undefined,
        amount: provider.amount_type === 'open' ? amount : undefined,
        transaction_pin: pin,
        idempotency_key: newKey(),
      })
      const payment = response.data.data.payment as BillPayment
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bill-payments'] }),
        queryClient.invalidateQueries({ queryKey: ['banking'] }),
        queryClient.invalidateQueries({ queryKey: ['customer-dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications', 'unread'] }),
      ])
      setProvider(null)
      setReceipt(billReceipt(payment))
      setReceiptOpen(true)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  if (catalog.isLoading || !catalog.data) return <PageLoader label="Loading bill providers" />

  return (
    <div className="space-y-4 pb-2">
      <header>
        <Badge tone="gold" dot>Sandbox bill payments</Badge>
        <h1 className="mt-2 text-[26px] font-extrabold leading-none tracking-[-0.035em]">Pay bills & top up.</h1>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">Electricity, airtime, data, TV, internet, water and exam PINs — paid from your sandbox wallet.</p>
      </header>

      <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 scrollbar-thin">
        {catalog.data.map((item) => {
          const Icon = icons[item.icon] ?? ReceiptText
          const isActive = item.key === active?.key
          return (
            <button key={item.key} onClick={() => chooseCategory(item.key)} className={`flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3 py-2 text-[10px] font-bold transition ${isActive ? 'border-emerald bg-emerald text-white' : 'border-line bg-paper text-ink/70'}`}>
              <Icon className="h-3.5 w-3.5" /> {item.name}
            </button>
          )
        })}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${active?.name.toLowerCase()} providers`} className="input !rounded-full !pl-10" />
      </div>

      <section>
        <div className="mb-2 flex items-end justify-between px-1">
          <div>
            <p className="text-[12.5px] font-bold">{active?.name} providers</p>
            <p className="text-[9px] text-muted">{providers.length} available · tap to pay</p>
          </div>
          <span className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-emerald">Instant</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {providers.map((item) => (
            <button key={item.code} onClick={() => openProvider(item)} className="app-card flex flex-col items-start gap-2 p-3.5 text-left transition active:scale-[0.99]">
              <span className="grid h-10 w-10 place-items-center rounded-full text-[8.5px] font-extrabold text-white shadow-sm" style={{ backgroundColor: item.color }}>{item.short.slice(0, 3)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[11.5px] font-bold leading-tight">{item.name}</span>
                <span className="mt-0.5 block truncate text-[8.5px] text-muted">{item.amount_type === 'plan' ? `${item.plans?.length ?? 0} plans` : item.identifier_label}</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 self-end text-muted" />
            </button>
          ))}
        </div>
        {!providers.length && <p className="app-card p-6 text-center text-[11px] text-muted">No provider matches “{search}”.</p>}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <div>
            <p className="text-[12.5px] font-bold">Recent bill payments</p>
            <p className="text-[9px] text-muted">Tap a payment to open and share its receipt.</p>
          </div>
          {(history.data?.length ?? 0) > 4 && <button onClick={() => setShowAllHistory((value) => !value)} className="text-[10px] font-bold text-emerald">{showAllHistory ? 'Show less' : 'View all'}</button>}
        </div>
        {history.isLoading ? (
          <div className="app-card p-5 text-center text-[10px] text-muted">Loading payments…</div>
        ) : !history.data?.length ? (
          <div className="app-card p-6 text-center">
            <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-cream text-muted"><ReceiptText className="h-4 w-4" /></span>
            <p className="mt-2 text-[11.5px] font-bold">No bills paid yet</p>
            <p className="mt-0.5 text-[10px] text-muted">Pick a provider above to make your first payment.</p>
          </div>
        ) : (
          <div className="app-card divide-y divide-line/60 overflow-hidden">
            {history.data.slice(0, showAllHistory ? 50 : 4).map((payment) => (
              <button key={payment.id} onClick={() => { setReceipt(billReceipt(payment)); setReceiptOpen(true) }} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-cream/60">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[8.5px] font-extrabold text-white" style={{ backgroundColor: payment.provider_color ?? '#087a45' }}>{(payment.provider_short ?? payment.provider_name).slice(0, 3)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11.5px] font-semibold">{payment.provider_name}</span>
                  <span className="block truncate text-[9px] text-muted">{payment.narration ?? payment.identifier} · {dateTime(payment.created_at)}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[11.5px] font-bold">{money(payment.amount)}</span>
                  <span className="block text-[8px] font-semibold uppercase tracking-[0.08em] text-emerald">Receipt</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <p className="text-center text-[9px] leading-4 text-muted">Sandbox payments only. No real biller is credited and no live provider API is called.</p>

      {provider && createPortal(
        <div className="fixed inset-0 z-[150] flex items-end justify-center bg-ink/50 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
          <div className="flex max-h-[94dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[28px] bg-cream shadow-2xl animate-rise sm:rounded-[28px]">
            <div className="flex items-center gap-3 border-b border-line/80 bg-paper px-4 py-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[9px] font-extrabold text-white" style={{ backgroundColor: provider.color }}>{provider.short.slice(0, 3)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{provider.name}</p>
                <p className="text-[9px] text-muted">{provider.category_name} · sandbox payment</p>
              </div>
              <button onClick={close} className="app-icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>

            <div className="overflow-y-auto p-4">
              {provider.meter_types && (
                <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-paper p-1.5">
                  {provider.meter_types.map((type) => (
                    <button key={type} onClick={() => { setMeterType(type); setValidation(null) }} className={`rounded-lg py-2 text-[10.5px] font-bold capitalize transition ${meterType === type ? 'bg-emerald text-white' : 'text-muted'}`}>{type}</button>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <Field label={provider.identifier_label} className="flex-1">
                  <input
                    value={identifier}
                    onChange={(event) => changeIdentifier(event.target.value)}
                    inputMode={provider.identifier === 'account' ? 'text' : 'numeric'}
                    className="input"
                    placeholder={provider.identifier === 'phone' ? '0803 000 0000' : provider.identifier === 'meter' ? '04123456789' : provider.identifier === 'smartcard' ? '7030000000' : 'Account ID or phone'}
                  />
                </Field>
                <button onClick={() => void verify()} disabled={busy !== null || !identifier.trim()} className="mb-[1px] h-[46px] shrink-0 rounded-xl border border-emerald/25 bg-emerald-soft px-3.5 text-[10.5px] font-bold text-emerald disabled:opacity-50">
                  {busy === 'validate' ? <Spinner /> : validation ? <Check className="h-4 w-4" /> : 'Verify'}
                </button>
              </div>

              {validation && (
                <div className="mt-2 rounded-xl border border-emerald/20 bg-emerald-soft/60 px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-deep"><CheckCircle2 className="h-3.5 w-3.5" /> Verified</p>
                  <p className="mt-1 text-[11px] font-bold">{validation.account_name}</p>
                  {validation.address && <p className="text-[9px] text-muted">{validation.address}</p>}
                  <p className="mt-1 flex items-center gap-1 text-[8px] text-muted"><ShieldCheck className="h-3 w-3" /> Simulated provider lookup</p>
                </div>
              )}

              {provider.amount_type === 'plan' ? (
                <div className="mt-4">
                  <p className="label">Choose a plan</p>
                  <div className="grid grid-cols-2 gap-2">
                    {provider.plans?.map((plan) => (
                      <button key={plan.code} onClick={() => setPlanCode(plan.code)} className={`rounded-xl border p-3 text-left transition ${planCode === plan.code ? 'border-emerald bg-emerald-soft/60' : 'border-line bg-paper'}`}>
                        <p className="text-[11px] font-bold">{plan.name}</p>
                        <p className="mt-0.5 text-[13px] font-extrabold text-emerald">{money(plan.amount)}</p>
                        {plan.validity && <p className="text-[8px] text-muted">{plan.validity}</p>}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mt-4">
                  <Field label="Amount (NGN)">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-muted">₦</span>
                      <input type="number" inputMode="decimal" min={provider.min} max={provider.max} value={amount} onChange={(event) => setAmount(event.target.value)} className="input !pl-7" placeholder="0.00" />
                    </div>
                  </Field>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {quickAmounts.filter((value) => value >= (provider.min ?? 0) && value <= (provider.max ?? 1000000)).map((value) => (
                      <button key={value} onClick={() => setAmount(String(value))} className={`rounded-full border px-3 py-1.5 text-[9.5px] font-bold ${amount === String(value) ? 'border-emerald bg-emerald text-white' : 'border-line bg-paper text-muted'}`}>{money(value)}</button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[8.5px] text-muted">Limits {money(provider.min ?? 0)} – {money(provider.max ?? 0)} per payment.</p>
                </div>
              )}

              <div className="mt-4 rounded-xl border border-line bg-paper px-3.5 py-3">
                <div className="flex items-center justify-between text-[10.5px]"><span className="text-muted">You pay</span><span className="text-[16px] font-extrabold tracking-[-0.02em]">{payAmount > 0 ? money(payAmount) : '—'}</span></div>
                <p className="mt-1 flex items-center gap-1 text-[8.5px] text-muted"><LockKeyhole className="h-3 w-3" /> Debited from your sandbox wallet · fee ₦0.00</p>
              </div>

              <div className="mt-3">
                <Field label="Transaction PIN">
                  <input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} className="input tracking-[0.45em]" placeholder="••••" />
                </Field>
              </div>

              {error && <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}

              <button onClick={() => void pay()} disabled={busy !== null || !validation || payAmount <= 0 || pin.length !== 4} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald text-[12px] font-bold text-white transition active:scale-[0.99] disabled:opacity-50">
                {busy === 'pay' ? <><Spinner /> Paying…</> : <>Pay {payAmount > 0 ? money(payAmount) : ''} <Sparkles className="h-3.5 w-3.5" /></>}
              </button>
              <p className="mt-2 text-center text-[8.5px] leading-4 text-muted">You will receive an on-screen receipt you can share as PNG or PDF.</p>
            </div>
          </div>
        </div>,
        document.body,
      )}

      <ReceiptSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={receipt} />
    </div>
  )
}
