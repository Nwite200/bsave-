import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Bell, CheckCircle2, Clock3, FileText, Landmark, PiggyBank, ReceiptText, Send, ShieldAlert,
  ShieldCheck, Target, Wallet,
} from 'lucide-react'
import { api } from '../../lib/api'
import { date, money, timeAgo, titleCase } from '../../lib/format'
import type { CustomerDashboardData } from '../../types'
import { Badge, Callout, EmptyState, LinkButton, PageLoader, Progress, StatCard, StatusBadge } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'

export function PortalDashboard() {
  const { user } = useAuth()
  const { data, isLoading } = useQuery({
    queryKey: ['customer-dashboard'],
    queryFn: async () => (await api.get('/customer/dashboard')).data as CustomerDashboardData,
  })

  if (isLoading || !data) return <PageLoader label="Preparing your dashboard" />

  const loan = data.active_loan
  const paidPercent = loan ? (Number(loan.total_paid) / Number(loan.total_repayment)) * 100 : 0

  return (
    <div>
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2"><Badge tone="green" dot>Welcome back</Badge><Badge tone="neutral">{data.customer.reference}</Badge></div>
          <h1 className="display text-[2.2rem] leading-none sm:text-[2.8rem]">Hello, {user?.name.split(' ')[0]}.</h1>
          <p className="mt-2 text-[12.5px] text-muted">Here is the honest picture of your money today.</p>
        </div>
        <div className="flex flex-wrap gap-2"><LinkButton to="/portal/applications/new" variant="dark" size="sm">New application <ArrowRight className="h-3.5 w-3.5" /></LinkButton><LinkButton to="/portal/savings" variant="outline" size="sm">Open goals</LinkButton></div>
      </div>

      {data.customer.kyc_status !== 'verified' && (
        <Callout tone="warning" title="Identity verification is not complete">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>You can start an application, but approval requires verified KYC. Current status: {titleCase(data.customer.kyc_status)}.</span>
            <Link to="/portal/kyc" className="shrink-0 font-bold text-emerald">Complete KYC →</Link>
          </div>
        </Callout>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Outstanding balance" value={money(loan?.outstanding_balance ?? 0)} hint={loan ? `${loan.reference} · ${titleCase(loan.status)}` : 'No active loan'} icon={<Wallet className="h-4 w-4" />} tone={loan ? 'green' : 'default'} />
        <StatCard label="Next payment" value={loan?.next_due_amount ? money(loan.next_due_amount) : '—'} hint={loan?.next_due_date ? `Due ${date(loan.next_due_date, { day: '2-digit', month: 'short' })}` : 'Nothing scheduled'} icon={<Clock3 className="h-4 w-4" />} />
        <StatCard label="Instalments left" value={loan?.remaining_instalments ?? 0} hint={loan ? `Monthly ${money(loan.monthly_instalment)}` : 'No active schedule'} icon={<FileText className="h-4 w-4" />} tone="gold" />
        <StatCard label="Security deposit" value={money(data.security_deposit?.amount_held ?? 0)} hint={data.security_deposit ? titleCase(data.security_deposit.status) : 'Not applicable'} icon={<Landmark className="h-4 w-4" />} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.25fr_.75fr]">
        <div className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Active loan</p>{loan && <StatusBadge status={loan.status} />}</div>
          {loan ? (
            <div className="p-5 sm:p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Outstanding on {loan.reference}</p><p className="display mt-1 text-[2.6rem] leading-none">{money(loan.outstanding_balance)}</p><p className="mt-1.5 text-[10.5px] text-muted">of {money(loan.total_repayment)} total repayment</p></div>
                <div className="sm:text-right"><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Total paid</p><p className="mt-1 text-[18px] font-bold text-emerald">{money(loan.total_paid)}</p></div>
              </div>
              <div className="mt-6"><Progress value={paidPercent} label /></div>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {[['Principal', money(loan.principal)], ['Monthly', money(loan.monthly_instalment)], ['Next due', loan.next_due_date ? date(loan.next_due_date) : '—']].map(([label, value]) => <div key={label} className="rounded-lg bg-cream p-3.5"><p className="text-[8.5px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[12px] font-bold">{value}</p></div>)}
              </div>
              <div className="mt-5 flex flex-wrap gap-2"><Link to="/portal/loans" className="btn-outline !py-2.5 !text-[11px]">View schedule <ArrowUpRight className="h-3.5 w-3.5" /></Link><Link to="/portal/repayments" className="btn-ghost !py-2.5 !text-[11px]">Payment history</Link></div>
            </div>
          ) : (
            <div className="p-5"><EmptyState icon={<Wallet className="h-5 w-5" />} title="No active loan" copy="When an approved loan is disbursed through the controlled process, it will appear here with its full schedule." action={<LinkButton to="/portal/applications/new" size="sm">Start an application</LinkButton>} /></div>
          )}
        </div>

        <div className="space-y-4">
          <div className="surface p-5">
            <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Identity</p><ShieldCheck className="h-4 w-4 text-emerald" /></div>
            <div className="mt-4 flex items-center gap-3">
              <span className={`grid h-10 w-10 place-items-center rounded-full ${data.customer.kyc_status === 'verified' ? 'bg-emerald-soft text-emerald' : 'bg-gold-soft text-[#8a6500]'}`}>{data.customer.kyc_status === 'verified' ? <CheckCircle2 className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}</span>
              <div><p className="text-[12px] font-bold">{data.customer.kyc_status === 'verified' ? 'Verified' : titleCase(data.customer.kyc_status)}</p><p className="text-[9.5px] text-muted">{data.customer.phone_verified ? 'Phone verified' : 'Phone not verified'} · {data.customer.email_verified ? 'Email verified' : 'Email not verified'}</p></div>
            </div>
            <Link to="/portal/kyc" className="mt-4 flex items-center justify-between rounded-lg bg-cream px-3 py-2.5 text-[10.5px] font-semibold">Manage identity <ArrowRight className="h-3 w-3" /></Link>
          </div>

          <div className="surface p-5">
            <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Applications</p><FileText className="h-4 w-4 text-emerald" /></div>
            <div className="mt-4 flex items-end justify-between"><div><p className="display text-[2.2rem] leading-none">{data.applications.total}</p><p className="mt-1 text-[9.5px] text-muted">{data.applications.pending} awaiting a decision</p></div>{data.applications.latest_status && <StatusBadge status={data.applications.latest_status} />}</div>
            <Link to="/portal/applications" className="mt-4 flex items-center justify-between rounded-lg bg-cream px-3 py-2.5 text-[10.5px] font-semibold">View applications <ArrowRight className="h-3 w-3" /></Link>
          </div>

          <div className="rounded-[1.1rem] border border-gold/25 bg-gold-soft/50 p-5">
            <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Savings & Goals</p><Target className="h-4 w-4 text-[#8a6500]" /></div>
            <div className="mt-4 flex items-end justify-between"><div><p className="display text-[2.2rem] leading-none">{data.savings.active_goals}</p><p className="mt-1 text-[9.5px] text-muted">active goals · {money(data.savings.target_total)} target</p></div></div>
            <Link to="/portal/savings" className="mt-4 flex items-center justify-between rounded-lg bg-paper/70 px-3 py-2.5 text-[10.5px] font-semibold">Open planner <ArrowRight className="h-3 w-3" /></Link>
          </div>
        </div>
      </div>

      <div className="mt-4 surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Banking services</p><p className="mt-1 text-[10px] text-muted">Accounts, payments, savings and loan repayment in one wallet.</p></div>
          <div className="flex items-center gap-2"><Badge tone="gold" dot>Sandbox</Badge><Link to="/portal/money" className="text-[10px] font-bold text-emerald">Open Money →</Link></div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Add money', '/portal/money', Landmark], ['Send money', '/portal/money', Send],
            ['Save to goal', '/portal/money', PiggyBank], ['Repay loan', '/portal/money', ReceiptText],
          ].map(([label, href, Icon]) => <Link key={label as string} to={href as string} className="flex items-center gap-2.5 rounded-lg border bg-cream/40 px-3 py-3 transition hover:border-emerald/30 hover:bg-paper"><Icon className="h-4 w-4 text-emerald" /><span className="text-[10.5px] font-semibold">{label as string}</span></Link>)}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
        <div className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent activity</p><Link to="/portal/notifications" className="text-[10px] font-semibold text-emerald">View all</Link></div>
          <div className="divide-y">
            {data.recent_activities.length ? data.recent_activities.map((item) => (
              <div key={item.id} className="flex gap-3 px-5 py-3.5">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-cream text-emerald"><Bell className="h-3 w-3" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-[11.5px] font-semibold">{item.title}</p><p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-muted">{item.body}</p></div>
                <span className="shrink-0 text-[9px] text-muted">{timeAgo(item.created_at)}</span>
              </div>
            )) : <div className="p-6 text-center text-[11px] text-muted">No recent activity.</div>}
          </div>
        </div>
        <div className="surface p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Quick actions</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              ['Check loan cost', '/calculator', Wallet], ['Complete KYC', '/portal/kyc', ShieldCheck],
              ['Plan a goal', '/portal/savings', Target], ['Get support', '/portal/support', Bell],
            ].map(([label, href, Icon]) => <Link key={label as string} to={href as string} className="flex flex-col gap-2 rounded-lg border bg-cream/40 p-3.5 transition hover:border-emerald/30 hover:bg-paper"><Icon className="h-4 w-4 text-emerald" /><span className="text-[10.5px] font-semibold">{label as string}</span></Link>)}
          </div>
          <div className="mt-4 rounded-lg bg-ink p-4 text-white">
            <p className="text-[10px] font-bold text-gold">A note on your deposit</p>
            <p className="mt-1 text-[9.5px] leading-4 text-white/50">Your security deposit is refundable and held separately. It is not interest and is not recognised as revenue.</p>
          </div>
        </div>
      </div>

      <p className="mt-4 text-center text-[9px] text-muted">Fees are fixed and shown upfront. No late-payment shaming. If something changes, talk to us early.</p>
    </div>
  )
}
