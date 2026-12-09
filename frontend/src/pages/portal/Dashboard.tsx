import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, Bell, Check, ChevronRight, Copy, CreditCard, Droplets, Eye, EyeOff,
  Gem, Globe, HandCoins, Landmark, PiggyBank, Plus, Receipt, ReceiptText, Send, ShieldCheck, Smartphone, Target, TrendingUp, Users,
  Tv, Wallet, Wifi, Zap,
} from 'lucide-react'
import { api } from '../../lib/api'
import { date, dateTime, money, timeAgo, titleCase } from '../../lib/format'
import type { CustomerDashboardData, SandboxDashboard } from '../../types'
import { PageLoader, Progress, StatusBadge } from '../../components/UI'
import { ReceiptSheet } from '../../components/ReceiptSheet'
import { transactionReceipt } from '../../lib/receiptData'
import type { ReceiptData } from '../../lib/receipt'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

const actions = [
  { label: 'Add money', icon: Plus, to: '/portal/money?action=deposit', tone: 'bg-[#e8f2ec] text-[#087a45]' },
  { label: 'Send', icon: Send, to: '/portal/money?action=send', tone: 'bg-[#e9f0ff] text-[#2f6fed]' },
  { label: 'Withdraw', icon: Banknote, to: '/portal/money?action=withdraw', tone: 'bg-[#fbf3dc] text-[#9a6f00]' },
  { label: 'Save', icon: PiggyBank, to: '/portal/savings', tone: 'bg-[#f1ecff] text-[#6c4bd8]' },
  { label: 'Invest', icon: Gem, to: '/portal/invest', tone: 'bg-gold-soft text-[#9a6f00]' },
  { label: 'Repay', icon: ReceiptText, to: '/portal/money?action=repay', tone: 'bg-[#e6f6f3] text-[#067a63]' },
  { label: 'Loans', icon: HandCoins, to: '/portal/loans', tone: 'bg-[#fff0e6] text-[#c2560f]' },
  { label: 'Bills', icon: Receipt, to: '/portal/bills', tone: 'bg-[#fbf3dc] text-[#9a6f00]' },
  { label: 'Airtime', icon: Smartphone, to: '/portal/bills?category=airtime', tone: 'bg-[#e8f2ec] text-[#087a45]' },
]

const billCategories = [
  { key: 'electricity', label: 'Electricity', icon: Zap, tone: 'bg-gold-soft text-[#9a6f00]' },
  { key: 'airtime', label: 'Airtime', icon: Smartphone, tone: 'bg-emerald-soft text-emerald' },
  { key: 'data', label: 'Data', icon: Wifi, tone: 'bg-[#e9f0ff] text-[#2f6fed]' },
  { key: 'tv', label: 'TV', icon: Tv, tone: 'bg-[#f1ecff] text-[#6c4bd8]' },
  { key: 'internet', label: 'Internet', icon: Globe, tone: 'bg-[#e6f6f3] text-[#067a63]' },
  { key: 'water', label: 'Water', icon: Droplets, tone: 'bg-[#e0f2fe] text-[#0369a1]' },
]

export function PortalDashboard() {
  const { user } = useAuth()
  const { toast } = useToast()
  const [hidden, setHidden] = useState(false)
  const [copied, setCopied] = useState(false)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['customer-dashboard'],
    queryFn: async () => (await api.get('/customer/dashboard')).data as CustomerDashboardData,
  })

  const { data: banking } = useQuery({
    queryKey: ['banking'],
    queryFn: async () => (await api.get('/customer/banking')).data.data as SandboxDashboard,
    retry: false,
  })

  if (isLoading || !data) return <PageLoader label="Preparing your money" />

  const loan = data.active_loan
  const paidPercent = loan ? (Number(loan.total_paid) / Number(loan.total_repayment)) * 100 : 0
  const balance = banking?.account.available_balance
  const goals = banking?.goals ?? []
  const recent = banking?.recent ?? []

  const copyAccount = async () => {
    if (!banking) return
    try {
      await navigator.clipboard.writeText(banking.account.account_number)
      setCopied(true)
      toast('Account number copied.', 'success')
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      toast('Could not copy the account number.', 'error')
    }
  }

  return (
    <div className="space-y-4">
      {data.customer.kyc_status !== 'verified' && (
        <Link to="/portal/kyc" className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-gold-soft/70 px-4 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper text-[#9a6f00]"><ShieldCheck className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-bold text-[#715200]">Finish your identity check</span>
            <span className="block text-[10px] text-[#8a6500]/80">Status: {titleCase(data.customer.kyc_status)} · unlock full limits</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#9a6f00]" />
        </Link>
      )}

      {/* Wallet card */}
      <section className="wallet-card">
        <div className="relative z-10">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">Available balance</p>
                <button onClick={() => setHidden((v) => !v)} className="shrink-0 text-white/55 transition hover:text-white" aria-label={hidden ? 'Show balance' : 'Hide balance'}>
                  {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="wallet-amount mt-1.5">{hidden ? '₦ ••••••' : money(balance ?? 0)}</p>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.1em] text-gold">Sandbox</span>
          </div>

          <button onClick={() => void copyAccount()} className="mt-3 flex items-center gap-2 text-[10.5px] text-white/60 transition hover:text-white">
            <span className="font-mono tracking-[0.08em]">{banking?.account.account_number ?? 'Wallet not opened'}</span>
            {banking && (copied ? <Check className="h-3 w-3 text-gold" /> : <Copy className="h-3 w-3" />)}
          </button>
          <p className="mt-0.5 truncate text-[9px] text-white/35">{banking?.account.account_name ?? user?.name} · {banking?.account.reference ?? data.customer.reference}</p>

          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-[9px]">
            <div><p className="text-white/40">Money in</p><p className="mt-0.5 text-[11px] font-bold text-[#8ef0bd]">{banking ? money(banking.month.money_in) : '—'}</p></div>
            <div><p className="text-white/40">Money out</p><p className="mt-0.5 text-[11px] font-bold text-gold">{banking ? money(banking.month.money_out) : '—'}</p></div>
            <div><p className="text-white/40">In savings</p><p className="mt-0.5 text-[11px] font-bold text-white/85">{banking ? money(banking.savings_funded) : '—'}</p></div>
          </div>

          <div className="mt-4 flex gap-2">
            <Link to="/portal/money?action=deposit" className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white py-2.5 text-[11.5px] font-bold text-emerald-deep transition active:scale-[0.98]"><Plus className="h-3.5 w-3.5" /> Add money</Link>
            <Link to="/portal/money?action=send" className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 py-2.5 text-[11.5px] font-bold text-white transition active:scale-[0.98]"><Send className="h-3.5 w-3.5" /> Send</Link>
          </div>
        </div>
        <span className="wallet-glow" aria-hidden="true" />
        <span className="wallet-rings" aria-hidden="true" />
      </section>

      {/* Quick actions */}
      <section className="app-card p-3.5">
        <div className="grid grid-cols-4 gap-x-1 gap-y-3.5">
          {actions.map((action) => (
            <Link key={action.label} to={action.to} className="group flex flex-col items-center gap-1.5">
              <span className={`grid h-12 w-12 place-items-center rounded-full ${action.tone} transition group-active:scale-95`}><action.icon className="h-[19px] w-[19px]" /></span>
              <span className="text-[9.5px] font-semibold text-ink/75">{action.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Bill payments */}
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <div>
            <p className="text-[12px] font-bold tracking-[-0.01em]">Pay bills</p>
            <p className="text-[9px] text-muted">Electricity, airtime, data, TV and internet.</p>
          </div>
          <Link to="/portal/bills" className="text-[10px] font-bold text-emerald">See all</Link>
        </div>
        <div className="app-card grid grid-cols-3 gap-y-3 p-3.5 sm:grid-cols-6">
          {billCategories.map((item) => (
            <Link key={item.key} to={`/portal/bills?category=${item.key}`} className="flex flex-col items-center gap-1.5">
              <span className={`grid h-11 w-11 place-items-center rounded-full ${item.tone}`}><item.icon className="h-[18px] w-[18px]" /></span>
              <span className="text-[9px] font-semibold text-ink/75">{item.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Virtual cards */}
      <Link to="/portal/cards" className="relative flex items-center gap-3 overflow-hidden rounded-[22px] bg-[linear-gradient(132deg,#182a20,#0b1710)] p-4 text-white">
        <span className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-gold/15 blur-2xl" />
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-gold"><CreditCard className="h-5 w-5" /></span>
        <span className="relative min-w-0 flex-1">
          <span className="block text-[12px] font-bold">Virtual cards</span>
          <span className="mt-0.5 block text-[9.5px] leading-4 text-white/50">Create a branded card, set a limit and freeze it instantly.</span>
        </span>
        <span className="relative shrink-0 rounded-lg bg-white px-3 py-2 text-[9.5px] font-bold text-ink">Manage</span>
      </Link>

      {/* Daily savings */}
      <Link to="/portal/daily-savings" className="relative flex items-center gap-3 overflow-hidden rounded-[22px] bg-[linear-gradient(132deg,#0b5c3f,#04301f)] p-4 text-white">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-[#8ef0bd]"><Landmark className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[12px] font-bold">Daily savings</span><span className="mt-0.5 block text-[9.5px] leading-4 text-white/55">Your DSA account, field credits and daily progress.</span></span>
        <span className="shrink-0 rounded-lg bg-white px-3 py-2 text-[9.5px] font-bold text-ink">Open</span>
      </Link>

      {/* Ajo groups */}
      <Link to="/portal/ajo" className="relative flex items-center gap-3 overflow-hidden rounded-[22px] bg-[linear-gradient(132deg,#7a5400,#4a3200)] p-4 text-white">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-gold"><Users className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[12px] font-bold">Ajo group savings</span><span className="mt-0.5 block text-[9.5px] leading-4 text-white/55">Form a group of 5–30. Admin approves the payout order.</span></span>
        <span className="shrink-0 rounded-lg bg-white px-3 py-2 text-[9.5px] font-bold text-ink">Open</span>
      </Link>

      {/* Loan snapshot */}
      {loan ? (
        <section className="app-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Your active loan</p>
            <StatusBadge status={loan.status} />
          </div>
          <div className="p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[9px] uppercase tracking-[0.1em] text-muted">Outstanding</p>
                <p className="mt-0.5 text-[24px] font-extrabold leading-none tracking-[-0.03em]">{money(loan.outstanding_balance)}</p>
              </div>
              <div className="text-right">
                <p className="text-[9px] uppercase tracking-[0.1em] text-muted">Next due</p>
                <p className="mt-0.5 text-[12px] font-bold text-emerald">{loan.next_due_date ? date(loan.next_due_date, { day: '2-digit', month: 'short' }) : '—'}</p>
              </div>
            </div>
            <div className="mt-3"><Progress value={paidPercent} /></div>
            <div className="mt-2 flex items-center justify-between text-[9px] text-muted">
              <span>{paidPercent.toFixed(0)}% repaid · {loan.remaining_instalments} instalments left</span>
              <span className="font-semibold text-ink">Monthly {money(loan.monthly_instalment)}</span>
            </div>
            <div className="mt-3 flex gap-2">
              <Link to="/portal/money?action=repay" className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald py-2.5 text-[11px] font-bold text-white">Repay now</Link>
              <Link to={`/portal/loans`} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-line py-2.5 text-[11px] font-bold text-ink">View schedule</Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-[22px] bg-ink p-4 text-white">
          <span className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-emerald/40 blur-2xl" />
          <span className="absolute -bottom-12 right-16 h-24 w-24 rounded-full bg-gold/15 blur-2xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.12em] text-gold"><TrendingUp className="h-3 w-3" /> Loans</span>
            <p className="mt-3 text-[20px] font-extrabold leading-tight tracking-[-0.03em]">A clear loan,<br />no surprises.</p>
            <p className="mt-1.5 text-[10.5px] leading-4 text-white/50">See the full cost and schedule before you accept. Fixed fees, shown upfront.</p>
            <Link to="/portal/applications/new" className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-[11px] font-bold text-ink">Check what you qualify for <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        </section>
      )}

      {/* VIP Investment */}
      <Link to="/portal/invest" className="app-card flex items-center gap-3 p-3.5 transition hover:border-emerald/30">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[linear-gradient(140deg,#062e1d,#0b5d38)] text-gold"><Gem className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[11.5px] font-bold">VIP Investment <span className="rounded-full bg-gold-soft px-1.5 py-0.5 text-[7.5px] font-bold uppercase tracking-[0.08em] text-[#8a6500]">2.5% monthly</span></span>
          <span className="mt-0.5 block text-[9.5px] leading-4 text-muted">Earn a monthly return for 12 months and get your principal back at maturity.</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-emerald" />
      </Link>

      {/* Savings goals */}
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <p className="text-[12px] font-bold tracking-[-0.01em]">Savings goals</p>
          <Link to="/portal/savings" className="text-[10px] font-bold text-emerald">See all</Link>
        </div>
        {goals.length ? (
          <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 scrollbar-thin">
            {goals.slice(0, 6).map((goal) => {
              const pct = Number(goal.target_amount) > 0 ? (Number(goal.sandbox_balance) / Number(goal.target_amount)) * 100 : 0
              return (
                <Link key={goal.id} to={`/portal/savings/${goal.id}`} className="app-card w-[168px] shrink-0 snap-start p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-gold-soft text-[#9a6f00]"><Target className="h-4 w-4" /></span>
                    <span className="text-[8.5px] font-bold text-muted">{Math.min(100, pct).toFixed(0)}%</span>
                  </div>
                  <p className="mt-2.5 truncate text-[11.5px] font-bold">{goal.name}</p>
                  <p className="mt-0.5 text-[13px] font-extrabold text-emerald">{money(goal.sandbox_balance)}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/70"><span className="block h-full rounded-full bg-emerald" style={{ width: `${Math.min(100, pct)}%` }} /></div>
                  <p className="mt-1.5 text-[8.5px] text-muted">of {money(goal.target_amount)}</p>
                </Link>
              )
            })}
          </div>
        ) : (
          <Link to="/portal/savings" className="app-card flex items-center gap-3 p-4">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-gold-soft text-[#9a6f00]"><PiggyBank className="h-5 w-5" /></span>
            <span className="flex-1"><span className="block text-[12px] font-bold">Start a savings goal</span><span className="block text-[10px] text-muted">Rent, school fees, a business or a big trip.</span></span>
            <ChevronRight className="h-4 w-4 text-muted" />
          </Link>
        )}
      </section>

      {/* Recent transactions */}
      <section className="app-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
          <p className="text-[12px] font-bold">Recent transactions</p>
          <Link to="/portal/activity" className="text-[10px] font-bold text-emerald">View all</Link>
        </div>
        {recent.length ? (
          <ul className="divide-y divide-line/60">
            {recent.slice(0, 6).map((transaction) => {
              const credit = transaction.direction === 'credit'
              return (
                <li key={transaction.id}>
                  <button onClick={() => { setReceipt(transactionReceipt(transaction)); setReceiptOpen(true) }} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-cream/60">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${credit ? 'bg-emerald-soft text-emerald' : 'bg-[#fff0e6] text-[#c2560f]'}`}>
                      {credit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] font-semibold">{credit ? 'Money received' : titleCase(transaction.type)}</p>
                      <p className="truncate text-[9px] text-muted">{transaction.counterparty_name || transaction.narration || dateTime(transaction.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <p className={`text-[11.5px] font-bold ${credit ? 'text-emerald' : 'text-ink'}`}>{credit ? '+' : '−'}{money(transaction.amount)}</p>
                      <p className="text-[8.5px] text-muted">{timeAgo(transaction.created_at)}</p>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : data.recent_activities.length ? (
          <ul className="divide-y divide-line/60">
            {data.recent_activities.slice(0, 4).map((item) => (
              <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cream text-emerald"><Bell className="h-3.5 w-3.5" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold">{item.title}</p><p className="line-clamp-2 text-[9.5px] leading-4 text-muted">{item.body}</p></div>
                <span className="shrink-0 text-[8.5px] text-muted">{timeAgo(item.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-4 py-8 text-center">
            <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-cream text-muted"><Wallet className="h-4 w-4" /></span>
            <p className="mt-2 text-[11.5px] font-bold">No activity yet</p>
            <p className="mt-0.5 text-[10px] text-muted">Add sandbox money to see your first transaction.</p>
            <Link to="/portal/money?action=deposit" className="mt-3 inline-flex rounded-full bg-emerald px-4 py-2 text-[10.5px] font-bold text-white">Add money</Link>
          </div>
        )}
      </section>

      <p className="pb-1 text-center text-[9px] leading-4 text-muted">Budget Save is a simulation environment. Sandbox funds are not real money.</p>

      <ReceiptSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={receipt} />
    </div>
  )
}
