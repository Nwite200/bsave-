import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, LifeBuoy, Mail, MessageSquare, Phone, Send, Sparkles } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date } from '../../lib/format'
import { Badge, Callout, Field, PageHeader, Spinner, StatusBadge } from '../../components/UI'
import { usePublicConfig } from '../../hooks/usePublicConfig'
import { useToast } from '../../context/ToastContext'

interface ComplaintItem { id: number; reference: string; category: string; subject: string; description: string; status: string; priority: string; resolution?: string; created_at: string; resolved_at?: string }

export function PortalSupportPage() {
  const { data: config } = usePublicConfig()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [category, setCategory] = useState('Application')
  const { data, refetch } = useQuery({ queryKey: ['customer-complaints'], queryFn: async () => (await api.get('/customer/complaints')).data.data as { data: ComplaintItem[] } })

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('')
    const formEl = event.currentTarget
    const form = new FormData(formEl)
    try {
      const response = await api.post('/customer/complaints', { category, subject: form.get('subject'), description: form.get('description') })
      setSent(response.data.data.reference as string)
      toast('Complaint logged with a tracked reference.', 'success')
      await refetch()
      formEl.reset()
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Support" copy="A tracked, human path when something is unclear, delayed or wrong." badge={<Badge tone="green" dot>Complaint SLA 48h</Badge>} />
      <div className="grid gap-4 lg:grid-cols-[1.05fr_.75fr]">
        <div className="surface p-5 sm:p-6">
          <div className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-emerald" /><p className="text-[12px] font-bold">Log a complaint</p></div>
          {sent ? (
            <div className="mt-6 rounded-xl border border-emerald/20 bg-emerald-soft/50 p-6 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald" /><p className="mt-3 text-[13px] font-bold">Complaint logged</p><p className="mt-1 text-[10.5px] text-muted">Reference <span className="font-bold text-ink">{sent}</span></p><button onClick={() => setSent(null)} className="btn-outline mt-4">Log another</button></div>
          ) : (
            <form onSubmit={submit} className="mt-4 space-y-4">
              <Field label="Category"><select value={category} onChange={(e) => setCategory(e.target.value)} className="input"><option>Application</option><option>Repayment</option><option>KYC</option><option>Customer service</option><option>Security</option><option>Other</option></select></Field>
              <Field label="Subject"><input name="subject" required className="input" placeholder="A short summary" /></Field>
              <Field label="What happened?"><textarea name="description" required minLength={20} rows={5} className="input resize-none" placeholder="Include dates, references and the outcome you need." /></Field>
              {error && <p className="text-[10.5px] text-danger">{error}</p>}
              <button className="btn-dark w-full" disabled={busy}>{busy ? <><Spinner /> Submitting…</> : <><Send className="h-3.5 w-3.5" /> Submit complaint</>}</button>
              <p className="text-[9px] text-center text-muted">Do not include your full BVN, NIN, card number or password.</p>
            </form>
          )}

          <div className="mt-8 border-t pt-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Your complaints</p>
            <div className="mt-3 space-y-2">{data?.data?.length ? data.data.map((item) => <div key={item.id} className="rounded-lg border p-3.5"><div className="flex items-start justify-between gap-2"><div><p className="text-[11px] font-semibold">{item.subject}</p><p className="text-[9px] text-muted">{item.reference} · {date(item.created_at)}</p></div><StatusBadge status={item.status} /></div>{item.resolution && <p className="mt-2 text-[9.5px] leading-4 text-muted">Resolution: {item.resolution}</p>}</div>) : <p className="text-[10.5px] text-muted">No complaints logged.</p>}</div>
          </div>
        </div>

        <div className="space-y-4">
          <button onClick={() => window.dispatchEvent(new Event('budget-s:open-assistant'))} className="surface flex w-full items-center gap-3 p-4 text-left transition active:scale-[0.995]">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><Sparkles className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1"><span className="block text-[11.5px] font-bold">Ask Sandra</span><span className="block text-[9.5px] text-muted">Instant help with loans, bills and savings.</span></span>
            <span className="text-[9px] font-bold text-emerald">Chat →</span>
          </button>
          {[{ icon: Mail, label: 'Email', value: config?.brand.support_email }, { icon: Phone, label: 'Phone', value: config?.brand.support_phone }].map((item) => <div key={item.label} className="surface flex gap-3 p-4"><item.icon className="mt-0.5 h-4 w-4 text-emerald" /><div><p className="text-[9px] uppercase tracking-[0.1em] text-muted">{item.label}</p><p className="mt-1 text-[11.5px] font-semibold">{item.value}</p></div></div>)}
          <div className="rounded-[1.1rem] border border-emerald/15 bg-emerald-soft/40 p-5"><div className="flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-emerald" /><p className="text-[11px] font-bold">What happens next</p></div><ol className="mt-3 space-y-2 text-[9.5px] leading-4 text-muted"><li>1. We acknowledge your complaint within 48 hours.</li><li>2. A support officer reviews the facts and may ask for more detail.</li><li>3. You receive a written outcome.</li><li>4. If unresolved, ask for the compliance officer.</li></ol></div>
          <Callout tone="warning" title="Urgent security concern">If you suspect account compromise, contact support immediately and do not share passwords or one-time codes with anyone.</Callout>
          <div className="rounded-[1.1rem] border border-line bg-paper p-4 text-[9.5px] leading-4 text-muted">Unresolved after our final response? Ask for the compliance officer using the same complaint reference.</div>
        </div>
      </div>
    </div>
  )
}
