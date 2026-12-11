import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, Check, Copy, Landmark, RefreshCw, ShieldCheck, Wallet } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, money, titleCase } from '../../lib/format'
import type { AlatPayCollection, AlatPayWallet } from '../../types'
import { Badge, Callout, PageHeader, PageLoader, StatCard, StatusBadge } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

interface AdminAlatPay {
  config: { enabled: boolean; configured: boolean; mock: boolean; bank_name: string; webhook_url: string }
  summary: {
    wallets: number
    active_wallets: number
    pending_wallets: number
    total_collected: string
    collections: number
    last_collection_at?: string | null
    last_sync_at?: string | null
  }
  data: AlatPayWallet[]
  collections: AlatPayCollection[]
}

export function AdminAlatPayPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const query = useQuery({
    queryKey: ['admin-alatpay'],
    queryFn: async () => (await api.get('/admin/alatpay')).data as AdminAlatPay,
  })

  if (query.isLoading || !query.data) return <PageLoader label="Loading ALATPay collections" />

  const { config, summary, data, collections } = query.data

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-alatpay'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-banking-trial'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-banking-accounts'] })
  }

  const syncAll = async () => {
    setBusy('all')
    try {
      const response = await api.post('/admin/alatpay/sync')
      toast(response.data.message, 'success')
      await refresh()
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  const syncWallet = async (wallet: AlatPayWallet) => {
    setBusy(`wallet-${wallet.id}`)
    try {
      const response = await api.post(`/admin/alatpay/wallets/${wallet.id}/sync`)
      toast(response.data.message, 'success')
      await refresh()
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(config.webhook_url)
      setCopied(true)
      toast('Webhook URL copied.', 'success')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast('Could not copy the webhook URL.', 'error')
    }
  }

  return (
    <div>
      <PageHeader
        title="ALATPay collections"
        copy="Dedicated Wema accounts, bank-transfer collections and wallet reconciliation."
        badge={<Badge tone={config.configured ? 'green' : 'gold'} dot>{config.mock ? 'Simulator' : config.configured ? 'Live' : 'Not configured'}</Badge>}
        action={
          <>
            <button onClick={() => void refresh()} className="btn-outline !py-2.5 !text-[11px]" disabled={query.isFetching}><RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} /> Refresh</button>
            <button onClick={() => void syncAll()} className="btn-dark !py-2.5 !text-[11px]" disabled={!config.enabled || busy === 'all'}><Landmark className="h-3.5 w-3.5" /> {busy === 'all' ? 'Syncing…' : 'Sync all'}</button>
          </>
        }
      />

      {!config.configured ? (
        <Callout tone="warning" title="ALATPay keys are missing">
          Add <span className="font-mono">ALATPAY_BUSINESS_ID</span>, <span className="font-mono">ALATPAY_SECRET_KEY</span> and <span className="font-mono">ALATPAY_WEBHOOK_SECRET</span> to the backend environment, then set the webhook URL in the ALATPay dashboard.
        </Callout>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-paper px-4 py-3 text-[10px] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald" /><span className="font-semibold">Webhook endpoint</span><span className="font-mono text-muted">{config.webhook_url}</span></div>
          <button onClick={() => void copyWebhook()} className="inline-flex items-center gap-1.5 self-start rounded-lg border border-line px-2.5 py-1.5 text-[9px] font-bold text-ink sm:self-auto">{copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? 'Copied' : 'Copy URL'}</button>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Dedicated accounts" value={summary.wallets} hint={`${summary.active_wallets} active · ${summary.pending_wallets} pending OTP`} icon={<Building2 className="h-4 w-4" />} />
        <StatCard label="Collected" value={money(summary.total_collected)} hint="Credited to customer wallets" icon={<Wallet className="h-4 w-4" />} tone="green" />
        <StatCard label="Collections" value={summary.collections} hint={summary.last_collection_at ? `Last ${dateTime(summary.last_collection_at)}` : 'No collections yet'} icon={<Landmark className="h-4 w-4" />} tone="gold" />
        <StatCard label="Last sync" value={summary.last_sync_at ? dateTime(summary.last_sync_at).split(',')[0] : 'Never'} hint="Runs every 5 minutes" icon={<RefreshCw className="h-4 w-4" />} />
      </div>

      <section className="surface mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Dedicated accounts</p>
          <span className="text-[9px] text-muted">{data.length} shown</span>
        </div>
        {!data.length ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-cream text-emerald"><Building2 className="h-5 w-5" /></span>
            <p className="mt-3 text-[13px] font-bold">No dedicated accounts yet</p>
            <p className="mt-1 text-[11px] text-muted">Customers create them from Add money in the app.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-cream/60 text-[8.5px] uppercase tracking-[0.1em] text-muted">
                <tr>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Dedicated account</th>
                  <th className="px-4 py-2.5 text-right">Collected</th>
                  <th className="px-4 py-2.5">Last sync</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.map((wallet) => (
                  <tr key={wallet.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{wallet.customer?.full_name ?? 'Customer'}</p>
                      <p className="text-[8px] text-muted">{wallet.customer?.reference} · {wallet.customer?.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold">{wallet.account_number ?? '—'}</p>
                      <p className="text-[8px] text-muted">{wallet.account_name ?? 'OTP pending'} · {wallet.bank_name}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{money(wallet.total_collected)}</td>
                    <td className="px-4 py-3 text-muted">{wallet.last_synced_at ? dateTime(wallet.last_synced_at) : 'Never'}</td>
                    <td className="px-4 py-3"><StatusBadge status={wallet.status === 'active' ? 'active' : 'pending'} /><p className="mt-1 text-[8px] text-muted">{titleCase(wallet.status)}</p></td>
                    <td className="px-4 py-3 text-right">
                      {wallet.status === 'active' ? (
                        <button onClick={() => void syncWallet(wallet)} disabled={busy === `wallet-${wallet.id}`} className="rounded-lg border border-line px-2.5 py-1.5 text-[9px] font-bold text-ink transition hover:border-emerald/40 hover:text-emerald disabled:opacity-50">
                          {busy === `wallet-${wallet.id}` ? 'Syncing…' : 'Sync'}
                        </button>
                      ) : <span className="text-[9px] text-muted">Awaiting OTP</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surface mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent collections</p>
          <span className="text-[9px] text-muted">Latest 50</span>
        </div>
        {!collections.length ? (
          <p className="px-5 py-10 text-center text-[11px] text-muted">No bank-transfer collections yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-cream/60 text-[8.5px] uppercase tracking-[0.1em] text-muted">
                <tr><th className="px-4 py-2.5">Customer</th><th className="px-4 py-2.5">Narration</th><th className="px-4 py-2.5">Paid</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y">
                {collections.map((collection) => (
                  <tr key={collection.id}>
                    <td className="px-4 py-3"><p className="font-semibold">{collection.customer?.full_name ?? 'Customer'}</p><p className="text-[8px] text-muted">{collection.customer?.reference}</p></td>
                    <td className="px-4 py-3 text-muted">{collection.narration}</td>
                    <td className="px-4 py-3 text-muted">{dateTime(collection.paid_at ?? collection.credited_at)}</td>
                    <td className="px-4 py-3"><StatusBadge status={collection.status === 'credited' ? 'completed' : 'pending'} /></td>
                    <td className="px-4 py-3 text-right font-semibold">{money(collection.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-3 text-[9px] text-muted">ALATPay collections are reconciled from the provider before crediting. If a transfer is missing, run Sync or wait for the five-minute job.</p>
    </div>
  )
}
