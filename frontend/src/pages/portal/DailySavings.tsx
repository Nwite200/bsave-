import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Check, Copy, Landmark, Target, UserRound } from 'lucide-react'
import { api } from '../../lib/api'
import { dateTime, money, timeAgo } from '../../lib/format'
import type { DailySavingsSummary } from '../../types'
import { Badge, PageLoader } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

export function DailySavingsPage() {
  const { toast } = useToast()
  const [copied, setCopied] = useState(false)
  const query = useQuery({ queryKey: ['daily-savings'], queryFn: async () => (await api.get('/customer/daily-savings')).data.data as DailySavingsSummary })

  if (query.isLoading || !query.data) return <PageLoader label="Loading daily savings" />
  const { account, today_total, history, collected_total, successful_days = 0, missed_days = 0, outstanding = '0.00', expected_payout = '0.00' } = query.data
  const target = Number(account.daily_target) || 1
  const progress = Math.min(100, (Number(today_total) / target) * 100)

  const copyAccount = async () => {
    try {
      await navigator.clipboard.writeText(account.account_number)
      setCopied(true); toast('Daily savings account copied.', 'success')
      window.setTimeout(() => setCopied(false), 1600)
    } catch { toast('Could not copy.', 'error') }
  }

  return (
    <div className="space-y-4 pb-2">
      <header>
        <Badge tone="gold" dot>Daily savings · DSA</Badge>
        <h1 className="mt-2 text-[26px] font-extrabold leading-none tracking-[-0.035em]">Save every day.</h1>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">Your dedicated daily savings account. Field staff can credit you; you and your manager both get a record.</p>
      </header>

      <section className="wallet-card">
        <div className="relative z-10">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">Daily savings balance</p>
              <p className="wallet-amount mt-1.5">{money(account.balance)}</p>
            </div>
            <span className="shrink-0 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.1em] text-gold">Active</span>
          </div>
          <button onClick={() => void copyAccount()} className="mt-3 flex items-center gap-2 text-[10.5px] text-white/60">
            <span className="font-mono tracking-[0.08em]">{account.account_number}</span>
            {copied ? <Check className="h-3 w-3 text-gold" /> : <Copy className="h-3 w-3" />}
          </button>
          <p className="mt-0.5 text-[9px] text-white/35">{account.account_name} · Special daily savings account</p>
          <div className="mt-4 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between text-[9px]"><span className="text-white/40">Today · {money(today_total)}</span><span className="text-white/40">Target {money(account.daily_target)}</span></div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-gold" style={{ width: `${progress}%` }} /></div>
          </div>
        </div>
        <span className="wallet-glow" aria-hidden="true" /><span className="wallet-rings" aria-hidden="true" />
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="app-card p-3.5"><Target className="h-4 w-4 text-emerald" /><p className="mt-2 text-[8px] uppercase tracking-[0.1em] text-muted">Today</p><p className="mt-0.5 text-[15px] font-extrabold">{progress.toFixed(0)}%</p><p className="text-[8px] text-muted">of {money(account.daily_target)}</p></div>
        <div className="app-card p-3.5"><CalendarDays className="h-4 w-4 text-[#9a6f00]" /><p className="mt-2 text-[8px] uppercase tracking-[0.1em] text-muted">Successful days</p><p className="mt-0.5 text-[15px] font-extrabold">{successful_days}</p><p className="text-[8px] text-muted">{missed_days} missed</p></div>
        <div className="app-card p-3.5"><Landmark className="h-4 w-4 text-emerald" /><p className="mt-2 text-[8px] uppercase tracking-[0.1em] text-muted">Total collected</p><p className="mt-0.5 text-[15px] font-extrabold">{money(collected_total ?? account.balance)}</p><p className="text-[8px] text-muted">outstanding {money(outstanding)}</p></div>
        <div className="app-card p-3.5"><Check className="h-4 w-4 text-[#9a6f00]" /><p className="mt-2 text-[8px] uppercase tracking-[0.1em] text-muted">Expected payout</p><p className="mt-0.5 text-[15px] font-extrabold">{money(expected_payout)}</p><p className="text-[8px] text-muted">deduction {money(account.monthly_deduction ?? 0)}</p></div>
      </div>

      <section className="app-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line/70 px-4 py-3"><p className="text-[12px] font-bold">Daily savings activity</p><span className="text-[8.5px] font-bold uppercase tracking-[0.08em] text-emerald">Field credits</span></div>
        {history.length ? <ul className="divide-y divide-line/60">{history.map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><Landmark className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-[11.5px] font-semibold">{item.narration ?? 'Daily savings credit'}</p><p className="truncate text-[9px] text-muted">{item.agent ? `${item.agent} · ` : ''}{timeAgo(item.created_at)}</p></div>
            <div className="text-right"><p className="text-[11.5px] font-bold text-emerald">+{money(item.amount)}</p><p className="text-[8px] text-muted">Bal {money(item.balance_after)}</p></div>
          </li>
        ))}</ul> : <div className="p-6 text-center text-[10.5px] text-muted">No daily savings credits yet. Your field officer can credit this account.</div>}
      </section>

      <div className="app-card p-4">
        <div className="mb-2 grid grid-cols-2 gap-2 text-[9.5px]">
          <div><p className="text-[8px] uppercase tracking-[0.08em] text-muted">Cycle</p><p className="font-bold">{account.cycle_days ?? 30} days · {account.start_date ? dateTime(account.start_date).split(',')[0] : '—'}</p></div>
          <div><p className="text-[8px] uppercase tracking-[0.08em] text-muted">Next settlement</p><p className="font-bold">{account.next_settlement_date ? dateTime(account.next_settlement_date).split(',')[0] : '—'}</p></div>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] font-bold"><UserRound className="h-3.5 w-3.5 text-emerald" /> How field collection works</p>
        <p className="mt-1.5 text-[9.5px] leading-4 text-muted">Your field staff collects your daily amount and credits this special account. Every credit generates a receipt, updates this balance and notifies your manager automatically.</p>
      </div>
      <p className="text-center text-[9px] leading-4 text-muted">Daily savings are sandbox records. Last activity {history[0] ? dateTime(history[0].created_at) : '—'}.</p>
    </div>
  )
}
