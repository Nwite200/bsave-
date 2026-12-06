import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Landmark, LockKeyhole, RotateCcw, Search, Wallet } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { Loan, LoanApplication, Payment, Paginated, SecurityDeposit, SettlementQuote } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageHeader, PageLoader, Pagination, Progress, Spinner, StatusBadge, TableSkeleton } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

interface LoanIndex { loans: Paginated<Loan>; summary: { active: number; outstanding: number; disbursed: number; overdue: number } }
interface LoanDetail { data: Loan & { customer: { reference: string; first_name: string; last_name: string; phone: string; email: string }; application: LoanApplication; schedules: NonNullable<Loan['schedules']>; payments: Payment[]; securityDeposit?: SecurityDeposit; insurance?: { policy_number?: string; premium_amount: string; cover_amount: string; status: string } }; settlement: SettlementQuote | null; ledger: Array<Record<string, unknown>> }

export function AdminLoansPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({ queryKey: ['admin-loans', page, search], queryFn: async () => (await api.get('/admin/loans', { params: { page, search: search || undefined } })).data as LoanIndex })

  return (
    <div>
      <PageHeader title="Active loans" copy="Portfolio records, schedules and the immutable transaction trail." badge={<Badge tone="green" dot>{data?.summary.active ?? 0} active</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Active loans', data?.summary.active ?? 0], ['Outstanding', money(data?.summary.outstanding ?? 0)], ['Disbursed lifetime', money(data?.summary.disbursed ?? 0)], ['Overdue', data?.summary.overdue ?? 0]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.6rem] leading-none">{value}</p></div>)}</div>
      <div className="relative mb-4"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search loan or customer…" className="input !py-2.5 !pl-9 !text-[11.5px]" /></div>
      {isLoading ? <TableSkeleton /> : !data?.loans.data.length ? <EmptyState icon={<Wallet className="h-5 w-5" />} title="No loans match" /> : (
        <>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Loan</th><th>Customer</th><th>Principal</th><th>Outstanding</th><th>Paid</th><th>Status</th><th>Maturity</th><th /></tr></thead>
            <tbody>{data.loans.data.map((loan) => <tr key={loan.id}><td><Link to={`/admin/loans/${loan.id}`} className="font-semibold text-emerald">{loan.reference}</Link>{loan.is_test && <Badge tone="gold" className="ml-2">Test</Badge>}</td><td>{loan.customer?.first_name} {loan.customer?.last_name}</td><td>{money(loan.principal)}</td><td className="font-semibold">{money(loan.outstanding_balance)}</td><td className="text-emerald">{money(loan.total_paid)}</td><td><StatusBadge status={loan.status} /></td><td className="text-muted">{date(loan.maturity_date)}</td><td><Link to={`/admin/loans/${loan.id}`} className="text-[10px] font-bold text-emerald">Open</Link></td></tr>)}</tbody>
          </table></div>
          <Pagination page={data.loans.current_page ?? 1} lastPage={data.loans.last_page ?? 1} total={data.loans.total} onPage={setPage} />
        </>
      )}
    </div>
  )
}

export function AdminLoanDetailPage() {
  const { id } = useParams()
  const { hasPermission } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [reverseOpen, setReverseOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [payment, setPayment] = useState({ amount: '', method: 'transfer', provider_reference: '', notes: '' })
  const [reversePayment, setReversePayment] = useState<Payment | null>(null)
  const [reason, setReason] = useState('')
  const { data, isLoading } = useQuery({ queryKey: ['admin-loan', id], queryFn: async () => (await api.get(`/admin/loans/${id}`)).data as LoanDetail })

  if (isLoading || !data) return <PageLoader label="Loading loan file" />
  const loan = data.data
  const paidPercent = (Number(loan.total_paid) / Number(loan.total_repayment)) * 100

  const recordPayment = async () => {
    setBusy(true)
    try {
      await api.post(`/admin/loans/${loan.id}/payments`, { ...payment, idempotency_key: `admin-${loan.id}-${Date.now()}` })
      toast('Payment confirmed and posted to the ledger.', 'success')
      setPaymentOpen(false); setPayment({ amount: '', method: 'transfer', provider_reference: '', notes: '' })
      await queryClient.invalidateQueries({ queryKey: ['admin-loan', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const reverse = async () => {
    if (!reversePayment) return
    setBusy(true)
    try {
      await api.post(`/admin/payments/${reversePayment.id}/reverse`, { reason })
      toast('Payment reversed. Original record retained.', 'success')
      setReverseOpen(false); setReason(''); setReversePayment(null)
      await queryClient.invalidateQueries({ queryKey: ['admin-loan', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const refundDeposit = async () => {
    if (!window.confirm('Release the full security deposit and post the refund to the ledger?')) return
    setBusy(true)
    try {
      await api.post(`/admin/loans/${loan.id}/deposit/refund`, { reference: `REF-${Date.now()}`, confirm: true })
      toast('Security deposit released.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['admin-loan', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/admin/loans" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Active loans</Link>
      <PageHeader title={loan.reference} copy={`${loan.customer.first_name} ${loan.customer.last_name} · ${loan.customer.reference} · disbursed ${date(loan.disbursed_at)}`} badge={<><StatusBadge status={loan.status} />{loan.is_test && <Badge tone="gold">Simulation</Badge>}</>} action={<>{hasPermission('repayments.record') && <button onClick={() => setPaymentOpen(true)} className="btn-dark !py-2.5 !text-[10.5px]">Record repayment</button>}<button onClick={() => window.print()} className="btn-outline !py-2.5 !text-[10.5px]">Print</button></>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Outstanding', money(loan.outstanding_balance)], ['Principal', money(loan.principal)], ['Total paid', money(loan.total_paid)], ['Monthly', money(loan.monthly_instalment)]].map(([label, value]) => <div key={label} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p><p className="display mt-2 text-[1.6rem] leading-none">{value}</p></div>)}</div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_.75fr]">
        <div className="space-y-4">
          <div className="surface p-5"><div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Repayment schedule</p><span className="text-[9px] text-muted">{loan.schedules.length} instalments</span></div><div className="mt-4"><Progress value={paidPercent} label /></div><div className="mt-4 overflow-x-auto"><table className="data-table"><thead><tr><th>#</th><th>Due</th><th>Principal</th><th>Interest</th><th>Charges</th><th>Total</th><th>Paid</th><th>Status</th></tr></thead><tbody>{loan.schedules.map((row) => <tr key={row.id}><td className="text-muted">{row.installment_no}</td><td>{date(row.due_date)}</td><td>{money(row.principal_due)}</td><td>{money(row.interest_due)}</td><td>{money(Number(row.insurance_due) + Number(row.annual_charge_due))}</td><td className="font-semibold">{money(row.total_due)}</td><td className="text-emerald">{money(row.amount_paid)}</td><td><StatusBadge status={row.status} /></td></tr>)}</tbody></table></div></div>

          <div className="table-wrap"><div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Payment history</p><Badge tone="neutral">{loan.payments?.length ?? 0}</Badge></div><table className="data-table"><thead><tr><th>Receipt</th><th>Amount</th><th>Method</th><th>Status</th><th>Paid</th><th /></tr></thead><tbody>{loan.payments?.length ? loan.payments.map((item) => <tr key={item.id}><td className="font-semibold">{item.receipt_number ?? item.reference}</td><td className="font-bold">{money(item.amount)}</td><td>{titleCase(item.method)}</td><td><StatusBadge status={item.status} /></td><td className="text-muted">{date(item.paid_at)}</td><td>{hasPermission('payments.reverse') && item.status === 'confirmed' && <button onClick={() => { setReversePayment(item); setReverseOpen(true) }} className="text-muted hover:text-danger" aria-label="Reverse"><RotateCcw className="h-3.5 w-3.5" /></button>}</td></tr>) : <tr><td colSpan={6} className="text-[10px] text-muted">No payments recorded.</td></tr>}</tbody></table></div>

          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Ledger postings</p><div className="mt-3 space-y-1.5 text-[9.5px]">{data.ledger?.length ? data.ledger.map((entry) => <div key={String(entry.id)} className="flex items-center justify-between rounded-lg bg-cream px-3 py-2"><span className="font-mono text-[8.5px]">{String(entry.reference)}</span><span className="text-muted">{String(entry.type)}</span><span className="font-semibold">{money(String(entry.amount))}</span></div>) : <p className="text-[10px] text-muted">No ledger transactions linked through loan source (repayments post through payment source).</p>}</div></div>
        </div>

        <div className="space-y-4">
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Loan controls</p><div className="mt-4 space-y-2">
            {loan.status === 'awaiting_disbursement' && <button disabled className="btn-outline w-full !py-2.5 !text-[10px] opacity-60"><LockKeyhole className="h-3.5 w-3.5" /> Disbursement blocked by regulatory gate</button>}
            {loan.securityDeposit && ['held', 'refund_pending'].includes(loan.securityDeposit.status) && <button onClick={() => void refundDeposit()} disabled={busy} className="btn-outline w-full !py-2.5 !text-[10px]"><Landmark className="h-3.5 w-3.5" /> Release security deposit</button>}
            <button onClick={async () => { await api.post(`/admin/loans/${loan.id}/refresh`); toast('Statuses recalculated from posted records.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-loan', id] }) }} className="btn-outline w-full !py-2.5 !text-[10px]">Refresh statuses</button>
          </div><Callout tone="warning" title="Regulatory launch control">Live disbursement requires an out-of-band compliance gate key and approved status. There is no ordinary admin bypass.</Callout></div>

          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Deposit & insurance</p><div className="mt-3 space-y-2 text-[10px]"><div className="flex justify-between"><span className="text-muted">Deposit held</span><span className="font-semibold">{money(loan.securityDeposit?.amount_collected ?? 0)}</span></div><div className="flex justify-between"><span className="text-muted">Deposit status</span><StatusBadge status={loan.securityDeposit?.status} /></div><div className="flex justify-between"><span className="text-muted">Insurance premium</span><span className="font-semibold">{money(loan.insurance?.premium_amount ?? 0)}</span></div><div className="flex justify-between"><span className="text-muted">Policy</span><span className="font-semibold">{loan.insurance?.policy_number ?? '—'}</span></div></div></div>

          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Early settlement</p>{data.settlement ? <div className="mt-3 space-y-2 text-[10px]"><div className="flex justify-between"><span className="text-muted">Outstanding principal</span><span>{money(data.settlement.principal_outstanding)}</span></div><div className="flex justify-between"><span className="text-muted">Interest adjustment</span><span>{money(data.settlement.interest_adjustment)}</span></div><div className="flex justify-between border-t pt-2 font-bold"><span>Settlement</span><span>{money(data.settlement.settlement_amount)}</span></div></div> : <p className="mt-2 text-[10px] text-muted">Not active.</p>}</div>

          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Customer</p><div className="mt-3 text-[10.5px]"><p className="font-semibold">{loan.customer.first_name} {loan.customer.last_name}</p><p className="mt-0.5 text-[9px] text-muted">{loan.customer.phone} · {loan.customer.email}</p><div className="mt-2 flex gap-2"><Link to={`/admin/customers/${loan.customer_id}`} className="btn-outline flex-1 !py-2 !text-[9.5px]">Customer file</Link><Link to={`/admin/applications/${loan.application?.id}`} className="btn-outline flex-1 !py-2 !text-[9.5px]">Application</Link></div></div></div>
        </div>
      </div>

      <Modal open={paymentOpen} onClose={() => setPaymentOpen(false)} title="Record a repayment" footer={<><button onClick={() => setPaymentOpen(false)} className="btn-outline">Cancel</button><button onClick={() => void recordPayment()} disabled={busy} className="btn-dark">{busy ? <Spinner /> : 'Confirm & post'}</button></>}>
        <div className="space-y-3"><Callout tone="warning">Only record a payment after provider confirmation or authorised reconciliation. A customer screenshot alone is not sufficient.</Callout><div className="grid gap-3 sm:grid-cols-2"><Field label="Amount"><input type="number" min={1} value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} className="input" /></Field><Field label="Method"><select value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })} className="input"><option value="transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="direct_debit">Direct debit</option><option value="provider">Provider</option></select></Field></div><Field label="Provider reference"><input value={payment.provider_reference} onChange={(e) => setPayment({ ...payment, provider_reference: e.target.value })} className="input" /></Field><Field label="Notes"><textarea value={payment.notes} onChange={(e) => setPayment({ ...payment, notes: e.target.value })} rows={2} className="input resize-none" /></Field><p className="text-[9px] text-muted">Outstanding: {money(loan.outstanding_balance)}. The posting is idempotent and balanced.</p></div>
      </Modal>

      <Modal open={reverseOpen} onClose={() => setReverseOpen(false)} title="Reverse payment" footer={<><button onClick={() => setReverseOpen(false)} className="btn-outline">Cancel</button><button onClick={() => void reverse()} disabled={busy} className="btn-danger">{busy ? <Spinner /> : 'Post reversal'}</button></>}>
        <p className="text-[11px] leading-5 text-muted">This creates a reversal entry and recomputes the loan. The original payment record is retained, never deleted.</p>
        <Field label="Reason" className="mt-4"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required className="input resize-none" /></Field>
      </Modal>
    </div>
  )
}
