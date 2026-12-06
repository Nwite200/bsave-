import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Mail, Search, Send, UserRound } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { Customer, Loan, LoanApplication, Paginated, Payment } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageHeader, PageLoader, Pagination, Spinner, StatusBadge, TableSkeleton } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

interface CustomerDetail { data: Customer; applications: LoanApplication[]; loans: Loan[]; payments: Payment[]; summary: { active_loans: number; total_outstanding: number; total_repaid: number; applications: number } }

export function AdminCustomersPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({ queryKey: ['admin-customers', page, search], queryFn: async () => (await api.get('/admin/customers', { params: { page, search: search || undefined } })).data as Paginated<Customer> })

  return (
    <div>
      <PageHeader title="Customers" copy="Identity, relationship and portfolio context in one permission-controlled view." badge={<Badge tone="neutral">{data?.total ?? 0} customers</Badge>} />
      <div className="relative mb-4"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search name, reference, phone or email…" className="input !py-2.5 !pl-9 !text-[11.5px]" /></div>
      {isLoading ? <TableSkeleton /> : !data?.data.length ? <EmptyState icon={<UserRound className="h-5 w-5" />} title="No customers match" /> : (
        <>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Customer</th><th>Reference</th><th>Phone</th><th>KYC</th><th>Applications</th><th>Active loans</th><th>Outstanding</th><th /></tr></thead>
            <tbody>{data.data.map((customer) => <tr key={customer.id}><td><p className="font-semibold">{customer.first_name} {customer.last_name}</p><p className="text-[9px] text-muted">{customer.email}</p></td><td className="text-muted">{customer.reference}</td><td>{customer.phone}</td><td><StatusBadge status={customer.kyc_status} /></td><td>{(customer as Customer & { applications_count?: number }).applications_count ?? 0}</td><td>{(customer as Customer & { loans_count?: number }).loans_count ?? 0}</td><td className="font-semibold">{money((customer as Customer & { outstanding_total?: string }).outstanding_total ?? 0)}</td><td><Link to={`/admin/customers/${customer.id}`} className="text-[10px] font-bold text-emerald">Open</Link></td></tr>)}</tbody>
          </table></div>
          <Pagination page={data.current_page ?? 1} lastPage={data.last_page ?? 1} total={data.total} onPage={setPage} />
        </>
      )}
    </div>
  )
}

export function AdminCustomerDetailPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [messageOpen, setMessageOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ channel: 'in_app', subject: '', message: '' })
  const [notes, setNotes] = useState('')
  const { data, isLoading } = useQuery({ queryKey: ['admin-customer', id], queryFn: async () => (await api.get(`/admin/customers/${id}`)).data as CustomerDetail })

  if (isLoading || !data) return <PageLoader label="Loading customer file" />
  const customer = data.data

  const send = async () => {
    setBusy(true)
    try {
      await api.post(`/admin/customers/${customer.id}/message`, form)
      toast('Message queued.', 'success'); setMessageOpen(false); setForm({ channel: 'in_app', subject: '', message: '' })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const saveNotes = async () => {
    setBusy(true)
    try { await api.put(`/admin/customers/${customer.id}`, { notes }); toast('Notes saved.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-customer', id] }) } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/admin/customers" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Customers</Link>
      <PageHeader title={`${customer.first_name} ${customer.last_name}`} copy={`${customer.reference} · ${customer.phone} · ${customer.email}`} badge={<><StatusBadge status={customer.kyc_status} /><Badge tone="neutral">{titleCase(customer.employment_type)}</Badge></>} action={<><button onClick={() => setMessageOpen(true)} className="btn-outline !py-2.5 !text-[10.5px]"><Mail className="h-3.5 w-3.5" /> Message</button><Link to={`/admin/kyc/${customer.id}`} className="btn-dark !py-2.5 !text-[10.5px]">KYC file</Link></>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Applications', data.summary.applications], ['Active loans', data.summary.active_loans], ['Outstanding', money(data.summary.total_outstanding)], ['Total repaid', money(data.summary.total_repaid)]].map(([label, value]) => <div key={label} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p><p className="display mt-2 text-[1.6rem] leading-none">{value}</p></div>)}</div>
      <div className="grid gap-4 xl:grid-cols-[.75fr_1.25fr]">
        <div className="space-y-4">
          <div className="surface p-5"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-emerald text-[12px] font-bold text-white">{customer.first_name[0]}{customer.last_name[0]}</span><div><p className="text-[12px] font-bold">{customer.first_name} {customer.last_name}</p><p className="text-[9px] text-muted">{titleCase(customer.gender)} · {date(customer.date_of_birth)}</p></div></div><div className="mt-4 space-y-2 text-[10.5px]">{[['Monthly income', money(customer.monthly_income)], ['Employer', customer.employer_name], ['Job title', customer.job_title], ['Next of kin', customer.next_of_kin_name], ['Branch', customer.branch?.name], ['Credit score', customer.credit_score]].map(([label, value]) => <div key={label} className="flex justify-between gap-3 border-b py-2 last:border-0"><span className="text-muted">{label}</span><span className="text-right font-semibold">{value ?? '—'}</span></div>)}</div></div>
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Internal notes</p><textarea defaultValue={customer.notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="input mt-3 resize-none !text-[10.5px]" placeholder="Operational notes visible to authorised staff only." /><button onClick={() => void saveNotes()} disabled={busy} className="btn-outline mt-2 w-full !py-2 !text-[10px]">{busy ? <Spinner /> : 'Save notes'}</button></div>
          <Callout tone="info" title="Data isolation">This customer's records are only visible to staff with customer permissions. AI responses and portal endpoints are scoped to the authenticated customer.</Callout>
        </div>
        <div className="space-y-4">
          <div className="table-wrap"><div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Applications</p></div><table className="data-table"><thead><tr><th>Reference</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>{data.applications.length ? data.applications.map((item) => <tr key={item.id}><td><Link to={`/admin/applications/${item.id}`} className="font-semibold text-emerald">{item.reference}</Link></td><td>{money(item.principal)}</td><td><StatusBadge status={item.status} /></td><td className="text-muted">{date(item.created_at)}</td></tr>) : <tr><td colSpan={4} className="text-[10px] text-muted">No applications.</td></tr>}</tbody></table></div>
          <div className="table-wrap"><div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Loans</p></div><table className="data-table"><thead><tr><th>Reference</th><th>Principal</th><th>Outstanding</th><th>Status</th></tr></thead><tbody>{data.loans.length ? data.loans.map((loan) => <tr key={loan.id}><td><Link to={`/admin/loans/${loan.id}`} className="font-semibold text-emerald">{loan.reference}</Link></td><td>{money(loan.principal)}</td><td>{money(loan.outstanding_balance)}</td><td><StatusBadge status={loan.status} /></td></tr>) : <tr><td colSpan={4} className="text-[10px] text-muted">No loans.</td></tr>}</tbody></table></div>
          <div className="table-wrap"><div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent payments</p></div><table className="data-table"><thead><tr><th>Receipt</th><th>Loan</th><th>Amount</th><th>Status</th></tr></thead><tbody>{data.payments.length ? data.payments.map((payment) => <tr key={payment.id}><td className="font-semibold">{payment.receipt_number ?? payment.reference}</td><td>{payment.loan?.reference}</td><td>{money(payment.amount)}</td><td><StatusBadge status={payment.status} /></td></tr>) : <tr><td colSpan={4} className="text-[10px] text-muted">No payments.</td></tr>}</tbody></table></div>
        </div>
      </div>
      <Modal open={messageOpen} onClose={() => setMessageOpen(false)} title="Send customer message" footer={<><button onClick={() => setMessageOpen(false)} className="btn-outline">Cancel</button><button onClick={() => void send()} disabled={busy} className="btn-dark">{busy ? <Spinner /> : <><Send className="h-3.5 w-3.5" /> Queue message</>}</button></>}>
        <div className="space-y-3"><Field label="Channel"><select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} className="input"><option value="in_app">In-app</option><option value="email">Email</option><option value="sms">SMS (if configured)</option></select></Field><Field label="Subject"><input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="input" /></Field><Field label="Message"><textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} rows={4} className="input resize-none" /></Field><p className="text-[9px] leading-4 text-muted">Unconfigured channels are logged as queued only. The platform does not claim delivery without a provider confirmation.</p></div>
      </Modal>
    </div>
  )
}
