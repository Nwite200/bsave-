import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Activity, BarChart3, CheckCircle2, Clock3, FileText, Landmark, ShieldAlert,
  TrendingUp, UserPlus, Users, Wallet,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../../lib/api'
import { date, money, moneyCompact, number, percent } from '../../lib/format'
import type { AdminDashboardData } from '../../types'
import { Badge, PageHeader, PageLoader, StatusBadge } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'

export function AdminDashboardPage() {
  const { user } = useAuth()
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => (await api.get('/admin/dashboard')).data as AdminDashboardData,
  })

  if (isLoading || !data) return <PageLoader label="Compiling the command centre" />
  const { cards } = data

  return (
    <div>
      <PageHeader
        title={`Good day, ${user?.name.split(' ')[0]}.`}
        copy="Live portfolio, operations and control-room signals from the database."
        badge={<><Badge tone="gold" dot>Simulation mode</Badge><Badge tone="neutral">Regulatory: {data.environment.regulatory_status}</Badge></>}
        action={<><Link to="/admin/applications" className="btn-dark !py-2.5 !text-[11px]">Review applications</Link><Link to="/admin/reports" className="btn-outline !py-2.5 !text-[11px]">Reports</Link></>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Outstanding portfolio" value={moneyCompact(cards.total_outstanding)} hint={`${cards.active_loans} active loans`} icon={<Wallet className="h-4 w-4" />} tone="dark" />
        <Kpi label="Repayments received" value={moneyCompact(cards.total_repayments)} hint={`${percent(cards.collection_rate)} collection rate`} icon={<TrendingUp className="h-4 w-4" />} tone="green" />
        <Kpi label="Pending applications" value={number(cards.pending_applications)} hint={`${moneyCompact(cards.total_principal_disbursed)} disbursed lifetime`} icon={<FileText className="h-4 w-4" />} tone="gold" />
        <Kpi label="Overdue loans" value={number(cards.overdue_loans)} hint={`${cards.upcoming_repayments} due in 7 days`} icon={<ShieldAlert className="h-4 w-4" />} tone={cards.overdue_loans ? 'red' : 'default'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.45fr_.55fr]">
        <div className="surface p-5 sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Lending & collections</p><p className="mt-1 text-[10px] text-muted">Last six months · values from posted records</p></div>
            <div className="flex gap-4 text-[9px]"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald" /> Disbursed</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-gold" /> Repayments</span></div>
          </div>
          <div className="mt-6 h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trend} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="disbursed" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#087A45" stopOpacity={0.24} /><stop offset="100%" stopColor="#087A45" stopOpacity={0} /></linearGradient>
                  <linearGradient id="repaid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E6A800" stopOpacity={0.2} /><stop offset="100%" stopColor="#E6A800" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e9e3" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 9, fill: '#68766e' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: '#68766e' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => moneyCompact(v).replace('₦', '')} />
                <Tooltip formatter={(value) => money(Number(value))} contentStyle={{ fontSize: 10, borderRadius: 10, borderColor: '#e2e9e3' }} />
                <Area type="monotone" dataKey="disbursed" stroke="#087A45" strokeWidth={2} fill="url(#disbursed)" />
                <Area type="monotone" dataKey="repayments" stroke="#E6A800" strokeWidth={2} fill="url(#repaid)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface overflow-hidden">
          <div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Operations queue</p></div>
          <div className="divide-y">
            {[
              { label: 'Applications to review', value: data.queues.applications, to: '/admin/applications', icon: FileText, tone: 'gold' },
              { label: 'KYC verifications', value: data.queues.kyc_review, to: '/admin/kyc', icon: CheckCircle2, tone: 'gold' },
              { label: 'Overdue loans', value: data.queues.overdue, to: '/admin/overdue', icon: ShieldAlert, tone: 'red' },
              { label: 'Security deposits held', value: moneyCompact(cards.security_deposits_held), to: '/admin/deposits', icon: Landmark, tone: 'green' },
            ].map((item) => (
              <Link key={item.label} to={item.to} className="flex items-center gap-3 px-5 py-4 transition hover:bg-cream/60">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-cream text-emerald"><item.icon className="h-3.5 w-3.5" /></span>
                <div className="min-w-0 flex-1"><p className="text-[10.5px] font-semibold">{item.label}</p><p className="text-[9px] text-muted">Open queue</p></div>
                <span className="text-[16px] font-bold">{item.value}</span>
              </Link>
            ))}
          </div>
          <div className="m-4 rounded-lg bg-ink p-4 text-white">
            <p className="text-[9px] font-bold uppercase tracking-[0.13em] text-gold">Control notice</p>
            <p className="mt-2 text-[9.5px] leading-4 text-white/50">Live disbursement is disabled by the regulatory gate. The switch cannot be bypassed with an ordinary admin permission.</p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="surface p-5">
          <div className="flex items-center justify-between"><p className="text-[10px] font-bold uppercase tracking-[0.13em] text-muted">Customers</p><Users className="h-4 w-4 text-emerald" /></div>
          <p className="display mt-3 text-[2.2rem] leading-none">{number(cards.total_customers)}</p>
          <p className="mt-1.5 flex items-center gap-1 text-[9.5px] text-emerald"><UserPlus className="h-3 w-3" /> {cards.new_customers} new this month</p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-[9.5px]"><div className="rounded-lg bg-cream p-2.5"><span className="text-muted">Approved</span><p className="mt-0.5 font-bold">{cards.approved_applications}</p></div><div className="rounded-lg bg-cream p-2.5"><span className="text-muted">Rejected</span><p className="mt-0.5 font-bold">{cards.rejected_applications}</p></div></div>
        </div>
        <div className="surface p-5">
          <div className="flex items-center justify-between"><p className="text-[10px] font-bold uppercase tracking-[0.13em] text-muted">Portfolio quality</p><Activity className="h-4 w-4 text-emerald" /></div>
          <p className="display mt-3 text-[2.2rem] leading-none">{percent(cards.collection_rate)}</p>
          <p className="mt-1.5 text-[9.5px] text-muted">Collected against amount due to date</p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-[9.5px]"><div className="rounded-lg bg-cream p-2.5"><span className="text-muted">Disbursed</span><p className="mt-0.5 font-bold">{moneyCompact(cards.total_principal_disbursed)}</p></div><div className="rounded-lg bg-cream p-2.5"><span className="text-muted">Test loans</span><p className="mt-0.5 font-bold">{cards.test_loans}</p></div></div>
        </div>
        <div className="surface p-5">
          <div className="flex items-center justify-between"><p className="text-[10px] font-bold uppercase tracking-[0.13em] text-muted">Upcoming</p><Clock3 className="h-4 w-4 text-emerald" /></div>
          <p className="display mt-3 text-[2.2rem] leading-none">{number(cards.upcoming_repayments)}</p>
          <p className="mt-1.5 text-[9.5px] text-muted">Repayments due in the next seven days</p>
          <div className="mt-4 flex gap-2"><Link to="/admin/overdue" className="btn-outline flex-1 !py-2 !text-[9.5px]">Overdue</Link><Link to="/admin/collections" className="btn-outline flex-1 !py-2 !text-[9.5px]">Collections</Link></div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="table-wrap">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent applications</p><Link to="/admin/applications" className="text-[9.5px] font-bold text-emerald">All applications</Link></div>
          <table className="data-table">
            <thead><tr><th>Reference</th><th>Customer</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>{data.recent_applications.map((application) => <tr key={application.id}><td><Link to={`/admin/applications/${application.id}`} className="font-semibold text-emerald">{application.reference}</Link></td><td>{application.customer?.first_name} {application.customer?.last_name}</td><td>{moneyCompact(application.principal)}</td><td><StatusBadge status={application.status} /></td></tr>)}</tbody>
          </table>
        </div>
        <div className="table-wrap">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent payments</p><Link to="/admin/payments" className="text-[9.5px] font-bold text-emerald">All payments</Link></div>
          <table className="data-table">
            <thead><tr><th>Receipt</th><th>Customer</th><th>Amount</th><th>Date</th></tr></thead>
            <tbody>{data.recent_payments.map((payment) => <tr key={payment.id}><td className="font-semibold">{payment.receipt_number ?? payment.reference}</td><td>{payment.customer?.first_name} {payment.customer?.last_name}</td><td className="font-bold">{money(payment.amount)}</td><td className="text-muted">{date(payment.paid_at)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <p className="mt-3 flex items-center gap-2 text-[9px] text-muted"><BarChart3 className="h-3 w-3" /> {data.environment.note} Simulation records are included and labelled at loan level.</p>
    </div>
  )
}

function Kpi({ label, value, hint, icon, tone }: { label: string; value: string; hint: string; icon: React.ReactNode; tone: 'default' | 'green' | 'gold' | 'red' | 'dark' }) {
  const bg = { default: 'bg-paper', green: 'bg-emerald-soft/50', gold: 'bg-gold-soft/50', red: 'bg-danger/[0.035]', dark: 'bg-ink text-white' }[tone]
  return (
    <div className={`relative overflow-hidden rounded-[1.1rem] border p-4 ${bg}`}>
      <div className="flex items-start justify-between"><p className={`text-[9px] font-bold uppercase tracking-[0.12em] ${tone === 'dark' ? 'text-white/50' : 'text-muted'}`}>{label}</p><span className={tone === 'dark' ? 'text-gold' : 'text-emerald'}>{icon}</span></div>
      <p className="display mt-3 text-[1.9rem] leading-none">{value}</p>
      <p className={`mt-1.5 text-[9px] ${tone === 'dark' ? 'text-white/45' : 'text-muted'}`}>{hint}</p>
    </div>
  )
}
