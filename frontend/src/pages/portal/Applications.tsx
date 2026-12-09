import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, FileText, Plus, XCircle } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, dateTime, money, titleCase } from '../../lib/format'
import type { LoanApplication, LoanProduct, Paginated } from '../../types'
import { Badge, Callout, EmptyState, Field, LinkButton, PageHeader, PageLoader, Pagination, Spinner, StatusBadge, TableSkeleton } from '../../components/UI'
import { useQuote } from '../../components/LoanCalculatorCard'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

export function ApplicationsPage() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['customer-applications', page, status],
    queryFn: async () => (await api.get('/customer/applications', { params: { page, status: status || undefined, per_page: 10 } })).data as Paginated<LoanApplication>,
  })

  return (
    <div>
      <PageHeader title="Applications" copy="Every application keeps the pricing that applied on the day you submitted it." badge={<Badge tone="neutral">{data?.total ?? 0} total</Badge>} action={<LinkButton to="/portal/applications/new" variant="dark" size="sm"><Plus className="h-3.5 w-3.5" /> New application</LinkButton>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {[{ key: '', label: 'All' }, { key: 'pending', label: 'Pending' }, { key: 'awaiting_acceptance', label: 'Needs acceptance' }, { key: 'rejected', label: 'Rejected' }, { key: 'active', label: 'Active' }].map((item) => (
          <button key={item.key} onClick={() => { setStatus(item.key); setPage(1) }} className={`rounded-full border px-3 py-1.5 text-[10px] font-bold ${status === item.key ? 'border-emerald bg-emerald text-white' : 'bg-paper text-muted'}`}>{item.label}</button>
        ))}
      </div>

      {isLoading ? <TableSkeleton /> : !data?.data.length ? (
        <EmptyState icon={<FileText className="h-5 w-5" />} title="No applications yet" copy="Start with the calculator, then submit an application when the numbers feel right." action={<LinkButton to="/portal/applications/new" size="sm">Start an application</LinkButton>} />
      ) : (
        <>
          <div className="space-y-2.5">
            {data.data.map((application) => (
              <Link key={application.id} to={`/portal/applications/${application.id}`} className="app-card block p-4 transition active:scale-[0.995]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] font-bold">{application.reference}</p>
                    <p className="mt-0.5 truncate text-[10.5px] text-muted">{application.product_name} · {titleCase(application.category)}</p>
                  </div>
                  <StatusBadge status={application.status} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div><p className="text-[8px] uppercase tracking-[0.1em] text-muted">Principal</p><p className="mt-0.5 text-[11px] font-bold">{money(application.principal)}</p></div>
                  <div><p className="text-[8px] uppercase tracking-[0.1em] text-muted">Monthly</p><p className="mt-0.5 text-[11px] font-bold">{money(application.monthly_instalment)}</p></div>
                  <div><p className="text-[8px] uppercase tracking-[0.1em] text-muted">Submitted</p><p className="mt-0.5 text-[11px] font-semibold">{date(application.created_at, { day: '2-digit', month: 'short' })}</p></div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-line/70 pt-2.5"><span className="text-[9px] text-muted">Tap to view terms & schedule</span><span className="text-[10px] font-bold text-emerald">Open →</span></div>
              </Link>
            ))}
          </div>
          <Pagination page={data.current_page ?? page} lastPage={data.last_page ?? 1} total={data.total} onPage={setPage} />
        </>
      )}
    </div>
  )
}

export function NewApplicationPage() {
  const { user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [products, setProducts] = useState<LoanProduct[]>([])
  const [productId, setProductId] = useState<number | undefined>()
  const [amount, setAmount] = useState(100000)
  const [months, setMonths] = useState(6)
  const [purpose, setPurpose] = useState('')
  const [firstDue, setFirstDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void api.get('/public/products').then((response) => {
      const list = response.data.data as LoanProduct[]
      setProducts(list)
      if (list[0]) { setProductId(list[0].id); setAmount(Number(list[0].min_amount)); setMonths(list[0].min_duration_months) }
    })
  }, [])

  const product = products.find((item) => item.id === productId)
  const { data: quote, isFetching } = useQuote(amount, months, productId)

  useEffect(() => {
    if (!product) return
    if (months < product.min_duration_months) setMonths(product.min_duration_months)
    if (months > product.max_duration_months) setMonths(product.max_duration_months)
    if (amount < Number(product.min_amount)) setAmount(Number(product.min_amount))
    if (amount > Number(product.max_amount)) setAmount(Number(product.max_amount))
  }, [product, months, amount])

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const response = await api.post('/customer/applications', {
        loan_product_id: productId,
        principal: amount,
        duration_months: months,
        purpose,
        requested_first_due_date: firstDue || null,
      })
      toast(response.data.message, 'success')
      navigate(`/portal/applications/${response.data.data.id}`)
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/portal/applications" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Applications</Link>
      <PageHeader title="New application" copy="The numbers update as you adjust them. Nothing is submitted until you confirm." badge={<Badge tone="green" dot>Simulation mode</Badge>} />
      {user?.customer?.kyc_status !== 'verified' && <Callout tone="warning" title="KYC not verified">Your application can be submitted, but it will remain pending KYC until identity review is complete. <Link to="/portal/kyc" className="font-bold underline">Complete KYC</Link>.</Callout>}
      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_.75fr]">
        <form onSubmit={submit} className="surface p-5 sm:p-6">
          <div className="space-y-5">
            <Field label="Loan product">
              <div className="grid gap-2 sm:grid-cols-2">
                {products.map((item) => <button type="button" key={item.id} onClick={() => setProductId(item.id)} className={`rounded-lg border p-3 text-left transition ${productId === item.id ? 'border-emerald bg-emerald-soft/50' : 'bg-white hover:border-emerald/30'}`}><p className="text-[11px] font-bold">{item.name}</p><p className="mt-0.5 text-[9px] text-muted">{money(item.min_amount)} – {money(item.max_amount)}</p></button>)}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Principal" hint={product ? `${money(product.min_amount)} – ${money(product.max_amount)}` : undefined}><input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="input" min={Number(product?.min_amount ?? 10000)} max={Number(product?.max_amount ?? 5000000)} /></Field>
              <Field label="Duration (months)" hint={product ? `${product.min_duration_months}–${product.max_duration_months} months` : undefined}><input type="number" value={months} onChange={(e) => setMonths(Number(e.target.value))} className="input" min={product?.min_duration_months ?? 1} max={product?.max_duration_months ?? 24} /></Field>
            </div>
            <Field label="What is the loan for?" hint="Be specific. This helps the credit team assess the application."><textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={4} minLength={10} required className="input resize-none" placeholder="e.g. Working capital to purchase inventory ahead of the festive season." /></Field>
            <Field label="Preferred first repayment date (optional)" hint="The actual schedule is confirmed in your agreement."><input type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} className="input" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} /></Field>
            {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[11px] text-danger">{error}</p>}
            <div className="flex items-start gap-2.5 rounded-lg border bg-cream/60 p-3.5 text-[10px] leading-5 text-muted"><input type="checkbox" required className="mt-1 accent-emerald" /><span>I confirm the information is accurate and I understand this is an application, not an approval or a live loan offer.</span></div>
            <button className="btn-dark w-full" disabled={busy || !quote}>{busy ? <><Spinner /> Submitting…</> : <>Submit application <ArrowRight className="h-3.5 w-3.5" /></>}</button>
          </div>
        </form>

        <div className="space-y-4">
          <div className="surface overflow-hidden">
            <div className="border-b bg-ink px-5 py-4 text-white"><p className="text-[10px] font-bold uppercase tracking-[0.13em]">Your quote</p></div>
            {quote ? <div className="p-5">
              <p className="text-[9px] uppercase tracking-[0.12em] text-muted">Monthly instalment</p>
              <p className="display mt-1 text-[2.4rem] leading-none">{money(quote.monthly_instalment)}</p>
              <div className="mt-5 space-y-2.5 text-[10.5px]">
                {[['Interest', quote.interest_amount], ['Insurance', quote.insurance_amount], ['Annual charge', quote.annual_charge_amount], ['Total repayment', quote.total_repayment], ['Refundable deposit', quote.security_deposit_amount], ['Net disbursement', quote.net_disbursement]].map(([label, value]) => <div key={label} className={`flex justify-between ${label === 'Total repayment' || label === 'Refundable deposit' ? 'border-t pt-2.5 font-bold' : ''}`}><span className="text-muted">{label}</span><span>{money(value)}</span></div>)}
              </div>
              {isFetching && <p className="mt-3 flex items-center gap-1.5 text-[9px] text-muted"><Spinner /> Recalculating…</p>}
            </div> : <div className="p-5"><div className="skeleton h-48" /></div>}
          </div>
          <Callout tone="info" title="What happens next">A credit officer reviews your file. If approved, you will accept the agreement before any loan record is activated. Live disbursement remains disabled in this environment.</Callout>
        </div>
      </div>
    </div>
  )
}

export function ApplicationDetailPage() {
  const { id } = useParams()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data, isLoading } = useQuery({
    queryKey: ['customer-application', id],
    queryFn: async () => (await api.get(`/customer/applications/${id}`)).data.data as LoanApplication,
  })
  const [busy, setBusy] = useState(false)

  if (isLoading || !data) return <PageLoader label="Loading application" />

  const accept = async () => {
    setBusy(true)
    try {
      const response = await api.post(`/customer/applications/${data.id}/accept`)
      toast('Agreement accepted. Loan created and awaiting authorised disbursement.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['customer-applications'] })
      navigate(`/portal/loans/${response.data.data.id}`)
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const cancel = async () => {
    if (!window.confirm('Cancel this application? This cannot be undone.')) return
    setBusy(true)
    try {
      await api.post(`/customer/applications/${data.id}/cancel`)
      toast('Application cancelled.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['customer-application', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const steps = ['submitted', 'under_review', 'approved', 'awaiting_acceptance', 'awaiting_disbursement', 'active']
  const currentIndex = data.status === 'rejected' || data.status === 'cancelled' ? -1 : Math.max(0, steps.indexOf(data.status))

  return (
    <div>
      <Link to="/portal/applications" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Applications</Link>
      <PageHeader title={data.reference} copy={`${data.product_name} · submitted ${date(data.created_at)}`} badge={<StatusBadge status={data.status} />} action={<LinkButton to="/portal/support" variant="outline" size="sm">Ask support</LinkButton>} />

      <div className="grid gap-4 lg:grid-cols-[1fr_.72fr]">
        <div className="space-y-4">
          <div className="surface p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-3">{[['Principal', money(data.principal)], ['Total repayment', money(data.total_repayment)], ['Monthly', money(data.monthly_instalment)]].map(([label, value]) => <div key={label} className="rounded-lg bg-cream p-3.5"><p className="text-[8.5px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[14px] font-bold">{value}</p></div>)}</div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-[11px]">
              {[['Duration', `${data.duration_months} months`], ['Purpose', data.purpose], ['Refundable deposit', money(data.security_deposit_amount)], ['Net disbursement', money(data.net_disbursement)]].map(([label, value]) => <div key={label} className="border-t pt-2.5"><p className="text-[8.5px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 font-semibold">{value}</p></div>)}
            </div>
            {data.rejection_reason && <Callout tone="danger" title="Rejection reason">{data.rejection_reason}</Callout>}
            {data.decision_notes && <Callout tone="info" title="Review notes">{data.decision_notes}</Callout>}
          </div>

          <div className="surface p-5 sm:p-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Progress</p>
            <div className="mt-5 space-y-3">
              {steps.map((step, index) => {
                const complete = currentIndex >= index
                return <div key={step} className="flex items-center gap-3"><span className={`grid h-7 w-7 place-items-center rounded-full ${complete ? 'bg-emerald text-white' : 'border bg-cream text-muted'}`}>{complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}</span><div className="flex-1"><p className={`text-[11px] font-semibold ${complete ? 'text-ink' : 'text-muted'}`}>{titleCase(step)}</p></div>{index === currentIndex && <Badge tone="green">Current</Badge>}</div>
              })}
              {(data.status === 'rejected' || data.status === 'cancelled') && <div className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-danger/10 text-danger"><XCircle className="h-3.5 w-3.5" /></span><p className="text-[11px] font-semibold text-danger">{titleCase(data.status)}</p></div>}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {data.status === 'awaiting_acceptance' && (
            <div className="rounded-[1.1rem] border border-emerald/25 bg-emerald-soft/50 p-5">
              <p className="text-[12px] font-bold">Your agreement is ready</p>
              <p className="mt-1.5 text-[10.5px] leading-5 text-muted">Accepting creates the loan record and security deposit obligation. Read the terms before accepting.</p>
              <button onClick={() => void accept()} disabled={busy} className="btn-primary mt-4 w-full">{busy ? <Spinner /> : 'Review & accept agreement'}</button>
            </div>
          )}
          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Cost summary</p>
            <div className="mt-4 space-y-2 text-[10.5px]">
              {[['Principal', data.principal], ['Interest', data.interest_amount], ['Insurance', data.insurance_amount], ['Annual charge', data.annual_charge_amount], ['Refundable deposit', data.security_deposit_amount]].map(([label, value]) => <div key={label} className="flex justify-between"><span className="text-muted">{label}</span><span className="font-semibold">{money(value)}</span></div>)}
            </div>
            <div className="mt-4 border-t pt-3"><div className="flex justify-between"><span className="text-[10.5px] font-bold">Total repayment</span><span className="text-[12px] font-bold">{money(data.total_repayment)}</span></div></div>
          </div>
          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Timeline</p>
            <div className="mt-4 space-y-3 text-[10px]"><div><p className="text-muted">Submitted</p><p className="mt-0.5 font-semibold">{dateTime(data.submitted_at ?? data.created_at)}</p></div>{data.decision_at && <div><p className="text-muted">Decision</p><p className="mt-0.5 font-semibold">{dateTime(data.decision_at)}</p></div>}{data.approvals?.[0] && <div><p className="text-muted">Reviewed by</p><p className="mt-0.5 font-semibold">{data.approvals[0].approver?.name ?? 'Credit team'}</p></div>}</div>
          </div>
          {['draft', 'submitted', 'pending_kyc', 'info_required'].includes(data.status) && <button onClick={() => void cancel()} disabled={busy} className="btn-outline w-full !text-danger">Cancel application</button>}
        </div>
      </div>
    </div>
  )
}
