import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, CalendarClock, CheckCircle2, ChevronRight, Clock3, Gem, ShieldCheck,
  TrendingUp, Wallet,
} from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, dateTime, money, moneyCompact, titleCase } from '../../lib/format'
import type { VipInvestment, VipInvestmentIndex } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageLoader, Progress } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `vip-${Date.now()}-${Math.random().toString(16).slice(2)}`)

const statusTone = (status: string) => status === 'completed' ? 'green' : status === 'active' ? 'gold' : 'neutral'

export function InvestmentsPage() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { data, isLoading, error } = useQuery({
    queryKey: ['vip-investments'],
    queryFn: async () => (await api.get('/customer/vip-investments')).data as VipInvestmentIndex,
  })

  if (isLoading) return <PageLoader label="Loading VIP Investment" />

  const terms = data?.terms
  const summary = data?.summary
  const plans = data?.data ?? []
  const example = '1000000'
  const monthlyExample = Number(example) * ((terms?.monthly_rate_percent ?? 2.5) / 100)

  return (
    <div className="space-y-3.5 pb-2">
      <header>
        <h1 className="text-[26px] font-extrabold leading-none tracking-[-0.035em]">Put money to work.</h1>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">
          Earn {(terms?.monthly_rate_percent ?? 2.5).toFixed(1)}% of your principal every month for {terms?.tenor_months ?? 12} months. Your principal comes back at maturity.
        </p>
      </header>

      {error ? <Callout tone="warning" title="VIP Investment is unavailable">{apiErrorMessage(error)}</Callout> : null}

      <section className="relative overflow-hidden rounded-[22px] bg-[linear-gradient(140deg,#062e1d,#0b5d38_60%,#0a3b24)] p-4 text-white shadow-xl">
        <span className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-gold/20 blur-2xl" />
        <span className="pointer-events-none absolute -bottom-16 left-6 h-36 w-36 rounded-full bg-emerald/30 blur-2xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.12em] text-gold">
            <Gem className="h-3 w-3" /> {terms?.tenor_months ?? 12}-month plan
          </span>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Monthly</p><p className="mt-1 text-[18px] font-extrabold leading-none text-gold">{(terms?.monthly_rate_percent ?? 2.5).toFixed(1)}%</p></div>
            <div><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Term</p><p className="mt-1 text-[18px] font-extrabold leading-none">{terms?.tenor_months ?? 12} mo</p></div>
            <div><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Principal</p><p className="mt-1 text-[18px] font-extrabold leading-none">100%</p></div>
          </div>
          <div className="mt-4 rounded-xl bg-white/[0.07] p-3">
            <p className="text-[9px] text-white/50">Example · {money(example)} invested</p>
            <p className="mt-1 text-[11px] leading-5 text-white/80">
              <span className="font-bold text-white">{money(monthlyExample)}</span> every month
              <span className="mx-1 text-white/30">+</span>
              <span className="font-bold text-white">{money(example)}</span> back at month {terms?.tenor_months ?? 12}
            </p>
            <p className="mt-0.5 text-[9px] text-gold">Total return {money(monthlyExample * (terms?.tenor_months ?? 12))} · {(terms?.monthly_rate_percent ?? 2.5) * (terms?.tenor_months ?? 12)}% simple</p>
          </div>
          <button onClick={() => setOpen(true)} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-[11.5px] font-bold text-ink">
            <TrendingUp className="h-4 w-4" /> Start an investment
          </button>
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2">
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Invested</p><p className="mt-1 text-[13px] font-extrabold">{moneyCompact(summary?.active_principal ?? 0)}</p></div>
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Monthly</p><p className="mt-1 text-[13px] font-extrabold text-emerald">{money(summary?.monthly_income ?? 0)}</p></div>
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Earned</p><p className="mt-1 text-[13px] font-extrabold">{money(summary?.total_earned ?? 0)}</p></div>
      </div>

      {summary?.next_payout_at ? (
        <div className="app-card flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-gold-soft text-[#9a6f00]"><CalendarClock className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1"><p className="text-[10.5px] font-bold">Next payout {date(summary.next_payout_at)}</p><p className="text-[9px] text-muted">{money(summary.monthly_income)} across {summary.active_plans} active plan{summary.active_plans === 1 ? '' : 's'}</p></div>
        </div>
      ) : null}

      <div className="flex items-center justify-between px-1">
        <p className="text-[12px] font-bold tracking-[-0.01em]">Your plans</p>
        {plans.length ? <button onClick={() => setOpen(true)} className="text-[10px] font-bold text-emerald">New plan</button> : null}
      </div>

      {!plans.length ? (
        <div className="app-card p-6">
          <EmptyState
            icon={<Gem className="h-5 w-5" />}
            title="No VIP plan yet"
            copy={`Start from ${money(terms?.min_amount ?? 50000)} and receive a simple monthly return with your principal back at maturity.`}
            action={<button onClick={() => setOpen(true)} className="btn-emerald">Start your first plan</button>}
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {plans.map((plan) => <PlanCard key={plan.id} plan={plan} />)}
        </div>
      )}

      <Callout tone="warning" title="Sandbox simulation">
        VIP Investment uses test funds only. The monthly return and principal repayment are simulated inside Budget Save — no real money is invested or paid. A live product would require a licensed partner and regulated terms.
      </Callout>

      <CreatePlanModal
        open={open}
        onClose={() => setOpen(false)}
        terms={terms}
        onCreated={(plan) => { setOpen(false); void navigate(`/portal/invest/${plan.id}`) }}
      />
    </div>
  )
}

function PlanCard({ plan }: { plan: VipInvestment }) {
  const progress = Math.min(100, (plan.payouts_made / plan.tenor_months) * 100)
  return (
    <Link to={`/portal/invest/${plan.id}`} className="app-card block p-4 transition hover:border-emerald/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><p className="text-[13px] font-extrabold">{money(plan.principal)}</p><Badge tone={statusTone(plan.status)}>{titleCase(plan.status)}</Badge></div>
          <p className="mt-0.5 text-[9px] text-muted">{plan.reference} · started {date(plan.started_at)}</p>
        </div>
        <ChevronRight className="mt-0.5 h-4 w-4 text-muted" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div><p className="text-[8.5px] uppercase tracking-[0.08em] text-muted">Monthly return</p><p className="mt-0.5 text-[12px] font-bold text-emerald">+{money(plan.monthly_payout)}</p></div>
        <div className="text-right"><p className="text-[8.5px] uppercase tracking-[0.08em] text-muted">{plan.status === 'completed' ? 'Principal returned' : 'Principal at maturity'}</p><p className="mt-0.5 text-[12px] font-bold">{money(plan.principal)}</p></div>
      </div>
      <div className="mt-3"><Progress value={progress} /></div>
      <div className="mt-2 flex items-center justify-between text-[8.5px] text-muted">
        <span>{plan.payouts_made} of {plan.tenor_months} monthly payouts</span>
        <span>{plan.next_payout_at ? `Next ${date(plan.next_payout_at)}` : plan.status === 'completed' ? 'Matured' : '—'}</span>
      </div>
    </Link>
  )
}

export function InvestmentDetailPage() {
  const { id } = useParams()
  const { data, isLoading, error } = useQuery({
    queryKey: ['vip-investment', id],
    queryFn: async () => (await api.get(`/customer/vip-investments/${id}`)).data.data as VipInvestment,
    enabled: Boolean(id),
  })

  if (isLoading) return <PageLoader label="Loading your plan" />
  if (error || !data) return <div className="space-y-3"><Link to="/portal/invest" className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-emerald"><ArrowLeft className="h-3.5 w-3.5" /> All plans</Link><Callout tone="warning" title="Plan not found">{apiErrorMessage(error)}</Callout></div>

  const progress = Math.min(100, (data.payouts_made / data.tenor_months) * 100)
  const next = data.schedule.find((item) => item.status === 'due') ?? data.schedule.find((item) => item.status === 'upcoming')

  return (
    <div className="space-y-3.5 pb-2">
      <Link to="/portal/invest" className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-emerald"><ArrowLeft className="h-3.5 w-3.5" /> All plans</Link>

      <section className="relative overflow-hidden rounded-[22px] bg-[linear-gradient(140deg,#062e1d,#0b5d38_60%,#0a3b24)] p-4 text-white shadow-xl">
        <span className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-gold/20 blur-2xl" />
        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-white/45">{data.reference}</p>
              <p className="mt-1 text-[28px] font-extrabold leading-none">{money(data.principal)}</p>
              <p className="mt-1 text-[9px] text-white/45">{titleCase(data.status)} · {data.payouts_made} of {data.tenor_months} payouts</p>
            </div>
            <Badge tone={statusTone(data.status)}>{titleCase(data.status)}</Badge>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
            <div><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Monthly return</p><p className="mt-0.5 text-[14px] font-bold text-gold">+{money(data.monthly_payout)}</p></div>
            <div className="text-right"><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Total return</p><p className="mt-0.5 text-[14px] font-bold">{money(data.total_return)}</p></div>
          </div>
          <div className="mt-3"><Progress value={progress} /></div>
          <div className="mt-2 flex items-center justify-between text-[8.5px] text-white/45">
            <span>{progress.toFixed(0)}% paid</span>
            <span>{data.principal_returned_at ? 'Principal returned' : `Matures ${date(data.maturity_at)}`}</span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2">
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Paid so far</p><p className="mt-1 text-[12px] font-extrabold text-emerald">{money(data.total_paid)}</p></div>
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Next payout</p><p className="mt-1 text-[12px] font-extrabold">{next ? date(next.due_at) : '—'}</p></div>
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Monthly</p><p className="mt-1 text-[12px] font-extrabold">{money(data.monthly_payout)}</p></div>
      </div>

      <section className="app-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line/70 px-4 py-3">
          <CalendarClock className="h-3.5 w-3.5 text-muted" />
          <p className="text-[11px] font-bold">Payout schedule</p>
        </div>
        <ul className="divide-y divide-line/60">
          {data.schedule.map((item) => (
            <li key={`${item.kind}-${item.sequence}`} className="flex items-center gap-3 px-4 py-2.5">
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${item.status === 'paid' ? 'bg-emerald-soft text-emerald' : item.status === 'due' ? 'bg-gold-soft text-[#9a6f00]' : 'bg-cream text-muted'}`}>
                {item.status === 'paid' ? <CheckCircle2 className="h-3.5 w-3.5" /> : item.status === 'due' ? <Clock3 className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10.5px] font-semibold">{item.kind === 'principal' ? 'Principal returned' : `Month ${item.sequence} return`}</p>
                <p className="text-[8.5px] text-muted">{date(item.due_at)} · {item.status === 'paid' ? `paid ${dateTime(item.paid_at)}` : item.status}</p>
              </div>
              <p className={`text-[10.5px] font-bold ${item.kind === 'principal' ? 'text-ink' : 'text-emerald'}`}>+{money(item.amount)}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="app-card flex items-start gap-3 p-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><ShieldCheck className="h-4 w-4" /></span>
        <p className="text-[9.5px] leading-5 text-muted">
          Your principal is committed for the full {data.tenor_months}-month term. Monthly returns are credited to your sandbox wallet on each due date, and the principal is returned after the final payout.
        </p>
      </div>

      <Callout tone="warning" title="Simulation only">
        This plan is a sandbox demonstration. Returns and principal repayments are test entries, not real investment income.
      </Callout>
    </div>
  )
}

function CreatePlanModal({ open, onClose, terms, onCreated }: {
  open: boolean
  onClose: () => void
  terms?: VipInvestmentIndex['terms']
  onCreated: (plan: VipInvestment) => void
}) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('1000000')
  const [pin, setPin] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const rate = (terms?.monthly_rate_percent ?? 2.5) / 100
  const months = terms?.tenor_months ?? 12
  const min = Number(terms?.min_amount ?? 50000)
  const max = Number(terms?.max_amount ?? 5000000)
  const numeric = Number(amount.replace(/,/g, '')) || 0
  const monthly = useMemo(() => numeric * rate, [numeric, rate])
  const total = monthly * months
  const valid = numeric >= min && numeric <= max

  const quick = useMemo(() => [100000, 250000, 500000, 1000000].filter((value) => value >= min && value <= max), [min, max])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!valid) { setError(`Enter an amount between ${money(min)} and ${money(max)}.`); return }
    if (!accepted) { setError('Confirm that you understand this is a sandbox simulation.'); return }
    setBusy(true)
    try {
      const response = await api.post('/customer/vip-investments', {
        amount: numeric,
        idempotency_key: newKey(),
        transaction_pin: pin,
      })
      await queryClient.invalidateQueries({ queryKey: ['vip-investments'] })
      await queryClient.invalidateQueries({ queryKey: ['banking'] })
      await queryClient.invalidateQueries({ queryKey: ['activity'] })
      toast('VIP Investment started.', 'success')
      onCreated(response.data.data as VipInvestment)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Start a VIP Investment">
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-xl border border-line bg-cream/60 p-3 text-[10px] leading-5 text-muted">
          {(terms?.monthly_rate_percent ?? 2.5).toFixed(1)}% of your principal is paid every month for {months} months. Your full principal is returned after the final payout.
        </div>

        <Field label="Amount to invest" hint={`Minimum ${money(min)} · maximum ${money(max)}`}>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ''))}
            inputMode="decimal"
            className="input"
            placeholder="1,000,000"
          />
        </Field>

        <div className="flex flex-wrap gap-1.5">
          {quick.map((value) => (
            <button type="button" key={value} onClick={() => setAmount(String(value))} className={`rounded-lg border px-2.5 py-1.5 text-[9px] font-bold ${numeric === value ? 'border-emerald bg-emerald text-white' : 'border-line bg-paper text-muted'}`}>{money(value)}</button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-paper p-3">
          <div><p className="text-[8px] uppercase tracking-[0.08em] text-muted">Monthly return</p><p className="mt-1 text-[15px] font-extrabold text-emerald">{money(monthly)}</p></div>
          <div className="text-right"><p className="text-[8px] uppercase tracking-[0.08em] text-muted">Total return</p><p className="mt-1 text-[15px] font-extrabold">{money(total)}</p></div>
          <div className="col-span-2 border-t border-line/70 pt-2 text-[9px] text-muted">At maturity you receive {money(numeric)} principal + {money(total)} returns = <span className="font-bold text-ink">{money(numeric + total)}</span></div>
        </div>

        <Field label="Transaction PIN">
          <input value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" className="input tracking-[0.4em]" placeholder="••••" maxLength={4} />
        </Field>

        <label className="flex items-start gap-2 text-[10px] leading-4 text-muted">
          <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5" />
          <span>I understand this is a sandbox simulation using test funds, not a real investment product.</span>
        </label>

        {error ? <p className="rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-[10.5px] text-danger">{error}</p> : null}

        <button type="submit" disabled={busy} className="btn-emerald w-full disabled:opacity-60">{busy ? 'Starting…' : `Invest ${numeric > 0 ? money(numeric) : ''}`}</button>
        <p className="text-center text-[8.5px] text-muted"><Wallet className="mr-1 inline h-3 w-3" /> Funds move from your sandbox wallet.</p>
      </form>
    </Modal>
  )
}
