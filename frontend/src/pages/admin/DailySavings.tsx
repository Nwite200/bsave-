import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, Coins, Search } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, money } from '../../lib/format'
import type { DailySavingsTransaction } from '../../types'
import { Badge, Field, PageHeader, Spinner } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `ds-${Date.now()}-${Math.random()}`)

export function AdminDailySavingsPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [reference, setReference] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const query = useQuery({
    queryKey: ['admin-daily', search],
    queryFn: async () => (await api.get(`/admin/daily-savings?search=${encodeURIComponent(search)}`)).data as { data: DailySavingsTransaction[]; customers: Array<{ id: number; reference: string; first_name: string; last_name: string; phone: string }> },
  })

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await api.post('/admin/daily-savings/credit', { customer_reference: reference, amount, note: note || null, idempotency_key: newKey() })
      toast('Daily savings credited. Manager notified.', 'success')
      setReference(''); setAmount(''); setNote('')
      await queryClient.invalidateQueries({ queryKey: ['admin-daily'] })
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Daily savings" copy="Field staff credit a customer's special DSA account. Every credit notifies the manager and appears below." badge={<Badge tone="gold" dot>Field collection</Badge>} />
      <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
        <form onSubmit={submit} className="surface h-fit p-5">
          <p className="text-[12px] font-bold">Credit daily savings</p>
          <p className="mt-1 text-[10px] text-muted">Search by reference or phone, then credit the collected cash.</p>
          <div className="relative mt-4"><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" /><input value={search} onChange={(e) => setSearch(e.target.value)} className="input !pl-10" placeholder="Search customer name, phone or reference" /></div>
          {query.data?.customers?.length ? <div className="mt-2 flex flex-wrap gap-1.5">{query.data.customers.slice(0, 6).map((c) => <button type="button" key={c.id} onClick={() => setReference(c.reference)} className="rounded-full border bg-cream px-2.5 py-1 text-[9px] font-semibold hover:border-emerald/40">{c.first_name} {c.last_name} · {c.reference}</button>)}</div> : null}
          <div className="mt-3"><Field label="Customer reference or phone"><input value={reference} onChange={(e) => setReference(e.target.value)} required className="input font-mono" placeholder="BSC-000001" /></Field></div>
          <div className="mt-3"><Field label="Amount collected"><div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-muted">₦</span><input type="number" min={1} max={500000} value={amount} onChange={(e) => setAmount(e.target.value)} required className="input !pl-7" placeholder="0.00" /></div></Field></div>
          <div className="mt-3"><Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder="e.g. 07–09 Dec collection" /></Field></div>
          {error && <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
          <button disabled={busy} className="btn-dark mt-4 w-full">{busy ? <><Spinner /> Crediting…</> : 'Credit daily savings'}</button>
          <p className="mt-2 text-[8.5px] leading-4 text-muted">Manager, compliance and credit officers are notified automatically.</p>
        </form>

        <div className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[12px] font-bold">Recent field credits</p><Badge tone="green" dot>Live</Badge></div>
          <div className="divide-y">
            {(query.data?.data ?? []).map((tx) => (
              <div key={tx.id} className="flex items-center gap-3 px-5 py-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-soft text-emerald"><Coins className="h-3.5 w-3.5" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold">{tx.customer ?? tx.narration}</p><p className="truncate text-[9px] text-muted">{tx.customer_reference} · {tx.agent ?? 'Field staff'} · {dateTime(tx.created_at)}</p></div>
                <div className="text-right"><p className="text-[11px] font-bold text-emerald">+{money(tx.amount)}</p><p className="flex items-center justify-end gap-1 text-[8px] text-muted"><BadgeCheck className="h-2.5 w-2.5" /> {tx.reference}</p></div>
              </div>
            ))}
            {!query.data?.data?.length && <p className="p-6 text-center text-[10px] text-muted">No field credits yet.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
