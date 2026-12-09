import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Gem, Play, RefreshCw, TrendingUp, Wallet } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { VipInvestment, VipInvestmentTerms } from '../../types'
import { Badge, Callout, PageHeader, PageLoader, Progress, StatCard, StatusBadge } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

interface AdminVipIndex {
  terms: VipInvestmentTerms
  summary: {
    active_plans: number
    principal_held: string
    monthly_liability: string
    total_paid: string
    due_plans: number
    completed_plans: number
  }
  data: VipInvestment[]
}

export function AdminInvestmentsPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['admin-vip-investments'],
    queryFn: async () => (await api.get('/admin/vip-investments')).data as AdminVipIndex,
  })

  if (query.isLoading || !query.data) return <PageLoader label="Loading VIP investments" />

  const { data, summary, terms } = query.data

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-vip-investments'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-banking-trial'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-banking-accounts'] })
  }

  const runPayouts = async () => {
    setBusy('run')
    try {
      const response = await api.post('/admin/vip-investments/payouts/run')
      toast(response.data.message, 'success')
      await refresh()
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  const advance = async (plan: VipInvestment) => {
    setBusy(`advance-${plan.id}`)
    try {
      const response = await api.post(`/admin/vip-investments/${plan.id}/advance`)
      toast(response.data.message, 'success')
      await refresh()
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="VIP investments"
        copy={`${terms.monthly_rate_percent.toFixed(1)}% monthly for ${terms.tenor_months} months, principal returned at maturity.`}
        badge={<Badge tone="gold" dot>Sandbox product</Badge>}
        action={
          <>
            <button onClick={() => void refresh()} className="btn-outline !py-2.5 !text-[11px]" disabled={query.isFetching}><RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} /> Refresh</button>
            <button onClick={() => void runPayouts()} className="btn-dark !py-2.5 !text-[11px]" disabled={busy === 'run'}><Play className="h-3.5 w-3.5" /> {busy === 'run' ? 'Running…' : 'Run due payouts'}</button>
          </>
        }
      />

      <Callout tone="warning" title="Simulated product">
        VIP Investment moves test funds only. The monthly return is posted as an expense against the sandbox ledger, and the principal liability is released at maturity. No real money is invested.
      </Callout>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active plans" value={summary.active_plans} hint={`${summary.completed_plans} completed`} icon={<Gem className="h-4 w-4" />} />
        <StatCard label="Principal held" value={money(summary.principal_held)} hint="VIP liability (2030)" icon={<Wallet className="h-4 w-4" />} tone="green" />
        <StatCard label="Monthly liability" value={money(summary.monthly_liability)} hint="Returns due each month" icon={<TrendingUp className="h-4 w-4" />} tone="gold" />
        <StatCard label="Paid to date" value={money(summary.total_paid)} hint={summary.due_plans ? `${summary.due_plans} plan(s) due now` : 'No payouts due'} icon={<CalendarClock className="h-4 w-4" />} tone={summary.due_plans ? 'gold' : 'default'} />
      </div>

      <section className="surface mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Investment book</p>
          <span className="text-[9px] text-muted">{data.length} shown</span>
        </div>

        {!data.length ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-cream text-emerald"><Gem className="h-5 w-5" /></span>
            <p className="mt-3 text-[13px] font-bold">No VIP investments yet</p>
            <p className="mt-1 text-[11px] text-muted">Plans created from the customer app appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-cream/60 text-[8.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5 text-right">Principal</th>
                  <th className="px-4 py-2.5 text-right">Monthly</th>
                  <th className="px-4 py-2.5">Progress</th>
                  <th className="px-4 py-2.5">Next payout</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.map((plan) => {
                  const progress = Math.min(100, (plan.payouts_made / plan.tenor_months) * 100)
                  return (
                    <tr key={plan.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{plan.customer?.full_name ?? 'Customer'}</p>
                        <p className="text-[8px] text-muted">{plan.customer?.reference} · {plan.reference}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{money(plan.principal)}</td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-semibold text-emerald">{money(plan.monthly_payout)}</p>
                        <p className="text-[8px] text-muted">{money(plan.total_return)} total</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="w-24"><Progress value={progress} /></div>
                        <p className="mt-1 text-[8px] text-muted">{plan.payouts_made}/{plan.tenor_months} paid</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{plan.next_payout_at ? date(plan.next_payout_at) : '—'}</p>
                        <p className="text-[8px] text-muted">Matures {date(plan.maturity_at)}</p>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={plan.status === 'completed' ? 'completed' : 'active'} /><p className="mt-1 text-[8px] text-muted">{titleCase(plan.status)}</p></td>
                      <td className="px-4 py-3 text-right">
                        {plan.status === 'active' ? (
                          <button onClick={() => void advance(plan)} disabled={busy === `advance-${plan.id}`} className="rounded-lg border border-line px-2.5 py-1.5 text-[9px] font-bold text-ink transition hover:border-emerald/40 hover:text-emerald disabled:opacity-50">
                            {busy === `advance-${plan.id}` ? 'Paying…' : 'Simulate month'}
                          </button>
                        ) : <span className="text-[9px] text-muted">Matured</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-3 text-[9px] text-muted">“Simulate month” brings the next due date forward and pays one month immediately. Use it only for QA demonstrations.</p>
    </div>
  )
}
