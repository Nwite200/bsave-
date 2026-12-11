import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, money, titleCase } from '../../lib/format'
import type { PayoutConfig, PayoutRequest } from '../../types'
import { Badge, Callout, Field, Modal, PageHeader, PageLoader, StatCard } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

interface AdminPayoutPage {
  config: PayoutConfig
  summary: { total: number; pending: number; successful: number; failed: number; reversed: number; total_value: string }
  data: { data: PayoutRequest[]; current_page: number; last_page: number; total: number }
}

const tone = (status: string) => status === 'successful' ? 'green' : status === 'failed' ? 'red' : status === 'reversed' ? 'gold' : 'neutral'

export function AdminPayoutsPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<PayoutRequest | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['admin-payouts', status, search, page],
    queryFn: async () => (await api.get('/admin/payouts', { params: { status: status || undefined, search: search || undefined, page } })).data as AdminPayoutPage,
  })

  if (query.isLoading || !query.data) return <PageLoader label="Loading payouts" />

  const { config, summary, data } = query.data

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-payouts'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-banking-trial'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-banking-accounts'] })
  }

  const reconcile = async (payout: PayoutRequest) => {
    setBusy(`reconcile-${payout.id}`)
    try {
      const response = await api.post(`/admin/payouts/${payout.id}/reconcile`)
      toast(response.data.message, 'success')
      setSelected(response.data.data as PayoutRequest)
      await refresh()
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  const open = async (payout: PayoutRequest) => {
    setBusy(`open-${payout.id}`)
    try {
      const response = await api.get(`/admin/payouts/${payout.id}`)
      setSelected(response.data.data as PayoutRequest)
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Payouts"
        copy="Wema bank withdrawals, bank responses, reserved funds and reconciliation."
        badge={<Badge tone={config.enabled ? 'green' : 'gold'} dot>{config.mock ? 'Simulator' : config.enabled ? 'Live' : 'Disabled'}</Badge>}
        action={<button onClick={() => void refresh()} className="btn-outline !py-2.5 !text-[11px]" disabled={query.isFetching}><RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} /> Refresh</button>}
      />

      {!config.enabled ? (
        <Callout tone="warning" title="Live payouts are disabled">
          {config.verified ? 'Wema payout credentials are missing or the provider is not configured.' : 'The official Wema payout specification has not been verified. Live transfers are blocked until payloads, encryption fields, limits and credentials are confirmed.'}
        </Callout>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Unresolved" value={summary.pending} hint="Pending, processing or unknown" icon={<AlertTriangle className="h-4 w-4" />} tone={summary.pending ? 'gold' : 'default'} />
        <StatCard label="Successful" value={summary.successful} hint={money(summary.total_value)} icon={<ArrowUpRight className="h-4 w-4" />} tone="green" />
        <StatCard label="Failed" value={summary.failed} hint="Funds released to wallet" icon={<AlertTriangle className="h-4 w-4" />} />
        <StatCard label="Reversed" value={summary.reversed} hint="Bank reversals credited back" icon={<RefreshCw className="h-4 w-4" />} tone="gold" />
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Status" className="sm:w-48">
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }} className="input">
            <option value="">All statuses</option>
            {['pending', 'processing', 'successful', 'failed', 'unknown', 'reversed'].map((value) => <option key={value} value={value}>{titleCase(value)}</option>)}
          </select>
        </Field>
        <Field label="Search" className="flex-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} className="input !pl-10" placeholder="Reference, account, customer" />
          </div>
        </Field>
      </div>

      <section className="surface mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Withdrawal requests</p>
          <span className="text-[9px] text-muted">{data.total} total</span>
        </div>
        {!data.data.length ? (
          <p className="px-5 py-12 text-center text-[11px] text-muted">No payout requests match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-cream/60 text-[8.5px] uppercase tracking-[0.1em] text-muted">
                <tr><th className="px-4 py-2.5">Reference</th><th className="px-4 py-2.5">Customer</th><th className="px-4 py-2.5">Destination</th><th className="px-4 py-2.5 text-right">Amount</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Created</th><th className="px-4 py-2.5 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y">
                {data.data.map((payout) => (
                  <tr key={payout.id}>
                    <td className="px-4 py-3"><p className="font-mono font-semibold">{payout.reference}</p><p className="text-[8px] text-muted">{payout.provider_reference ?? 'No bank reference'}</p></td>
                    <td className="px-4 py-3"><p className="font-semibold">{payout.customer?.full_name ?? 'Customer'}</p><p className="text-[8px] text-muted">{payout.customer?.reference}</p></td>
                    <td className="px-4 py-3"><p className="font-semibold">{payout.bank_name}</p><p className="text-[8px] text-muted">{payout.account_number} · {payout.account_name}</p></td>
                    <td className="px-4 py-3 text-right font-semibold">{money(payout.amount)}</td>
                    <td className="px-4 py-3"><Badge tone={tone(payout.status)}>{titleCase(payout.status)}</Badge></td>
                    <td className="px-4 py-3 text-muted">{dateTime(payout.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => void open(payout)} disabled={busy === `open-${payout.id}`} className="rounded-lg border border-line px-2.5 py-1.5 text-[9px] font-bold text-ink hover:border-emerald/40 hover:text-emerald disabled:opacity-50">Inspect</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.last_page > 1 ? (
          <div className="flex items-center justify-between border-t px-5 py-3 text-[9px] text-muted">
            <button onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="font-bold disabled:opacity-40">Previous</button>
            <span>Page {data.current_page} of {data.last_page}</span>
            <button onClick={() => setPage((value) => Math.min(data.last_page, value + 1))} disabled={page >= data.last_page} className="font-bold disabled:opacity-40">Next</button>
          </div>
        ) : null}
      </section>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Payout ${selected.reference}` : 'Payout'} width="max-w-2xl">
        {selected ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={tone(selected.status)}>{titleCase(selected.status)}</Badge>
              <span className="text-[10px] text-muted">{selected.bank_name} · {selected.account_number}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-paper p-3 text-[10px]">
              <div><p className="text-muted">Amount</p><p className="mt-0.5 text-[14px] font-bold">{money(selected.amount)}</p></div>
              <div className="text-right"><p className="text-muted">Fee</p><p className="mt-0.5 text-[14px] font-bold">{money(selected.fee)}</p></div>
              <div><p className="text-muted">Beneficiary</p><p className="mt-0.5 font-semibold">{selected.account_name}</p></div>
              <div className="text-right"><p className="text-muted">Customer</p><p className="mt-0.5 font-semibold">{selected.customer?.full_name}</p></div>
              <div><p className="text-muted">Bank reference</p><p className="mt-0.5 font-mono">{selected.provider_reference ?? '—'}</p></div>
              <div className="text-right"><p className="text-muted">Attempts</p><p className="mt-0.5 font-semibold">{selected.attempts}</p></div>
            </div>

            {selected.provider_message ? <p className="rounded-lg border border-line bg-cream/60 px-3 py-2 text-[10px] leading-4 text-muted">{selected.provider_message}</p> : null}

            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-muted">Audit trail</p>
              <ul className="mt-2 space-y-1.5">
                {selected.events.map((event, index) => (
                  <li key={`${event.event}-${index}`} className="flex items-start gap-2 text-[9.5px]">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald" />
                    <div><p className="font-semibold">{titleCase(event.event)} <span className="font-normal text-muted">· {event.from_status ?? '—'} → {event.to_status ?? '—'}</span></p>{event.message ? <p className="text-[8.5px] text-muted">{event.message}</p> : null}<p className="text-[8px] text-muted">{dateTime(event.created_at)}</p></div>
                  </li>
                ))}
              </ul>
            </div>

            {selected.response_payload && Object.keys(selected.response_payload).length ? (
              <details className="rounded-lg border border-line bg-cream/50 p-3">
                <summary className="cursor-pointer text-[9.5px] font-bold text-muted">Redacted bank response</summary>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[8.5px] leading-4 text-muted">{JSON.stringify(selected.response_payload, null, 2)}</pre>
              </details>
            ) : null}

            {selected.can_reconcile ? (
              <button onClick={() => void reconcile(selected)} disabled={busy === `reconcile-${selected.id}`} className="btn-dark w-full !py-2.5 !text-[11px] disabled:opacity-60">
                <RefreshCw className={`h-3.5 w-3.5 ${busy === `reconcile-${selected.id}` ? 'animate-spin' : ''}`} /> {busy === `reconcile-${selected.id}` ? 'Checking bank…' : 'Reconcile with bank'}
              </button>
            ) : null}
            <p className="text-center text-[8.5px] text-muted">There is no manual success action. Only the bank response can settle a payout.</p>
          </div>
        ) : null}
      </Modal>

      <p className="mt-3 text-[9px] text-muted">A timeout or unknown response never releases funds automatically. Reconcile with the original reference; only a confirmed failure or reversal releases the reservation.</p>
    </div>
  )
}
