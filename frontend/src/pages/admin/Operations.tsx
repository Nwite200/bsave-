import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Download, Search } from 'lucide-react'
import { api, apiErrorMessage, downloadFile } from '../../lib/api'
import { date, dateTime, money, percent, timeAgo, titleCase } from '../../lib/format'
import type { Guarantor, LoanSchedule, Paginated, Payment, SecurityDeposit } from '../../types'
import { Badge, Callout, EmptyState, PageHeader, Pagination, StatusBadge, TableSkeleton, Tabs } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

export function AdminPaymentsPage() {
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({ queryKey: ['admin-payments', page], queryFn: async () => (await api.get('/admin/payments', { params: { page } })).data as { payments: Paginated<Payment>; summary: { confirmed_today: number; confirmed_month: number; pending: number; reversed: number } } })
  return (
    <div>
      <PageHeader title="Repayments" copy="Confirmed collections, receipts and reconciliation controls." badge={<Badge tone="green" dot>{money(data?.summary.confirmed_today ?? 0)} today</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Today', money(data?.summary.confirmed_today ?? 0)], ['This month', money(data?.summary.confirmed_month ?? 0)], ['Pending', data?.summary.pending ?? 0], ['Reversed', data?.summary.reversed ?? 0]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      {isLoading ? <TableSkeleton /> : <><div className="table-wrap"><table className="data-table"><thead><tr><th>Receipt</th><th>Customer</th><th>Loan</th><th>Amount</th><th>Method</th><th>Status</th><th>Paid</th></tr></thead><tbody>{data?.payments.data.map((payment) => <tr key={payment.id}><td className="font-semibold">{payment.receipt_number ?? payment.reference}</td><td>{payment.customer?.first_name} {payment.customer?.last_name}</td><td>{payment.loan?.reference}</td><td className="font-bold">{money(payment.amount)}</td><td>{titleCase(payment.method)}</td><td><StatusBadge status={payment.status} /></td><td className="text-muted">{date(payment.paid_at)}</td></tr>)}</tbody></table></div><Pagination page={data?.payments.current_page ?? 1} lastPage={data?.payments.last_page ?? 1} total={data?.payments.total} onPage={setPage} /></>}
      <p className="mt-3 text-[9px] text-muted">All postings are idempotent. Reversals retain the original receipt and create a balancing entry.</p>
    </div>
  )
}

export function AdminCollectionsPage() {
  const { data } = useQuery({ queryKey: ['admin-collections'], queryFn: async () => ({ summary: (await api.get('/admin/collections/summary')).data, upcoming: (await api.get('/admin/collections/upcoming')).data.data as LoanSchedule[] }) })
  return (
    <div>
      <PageHeader title="Collections" copy="What is due, what has been collected and what needs a human follow-up." badge={<Badge tone="green" dot>{percent(data?.summary.summary.collection_rate ?? 0)} collected</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Due this month', money(data?.summary.summary.due ?? 0)], ['Collected', money(data?.summary.summary.collected ?? 0)], ['Paid instalments', data?.summary.summary.paid_instalments ?? 0], ['Overdue instalments', data?.summary.summary.overdue_instalments ?? 0]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      <div className="table-wrap"><div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Upcoming repayments · next 7 days</p></div><table className="data-table"><thead><tr><th>Loan</th><th>Customer</th><th>Instalment</th><th>Due date</th><th>Amount</th><th>Status</th></tr></thead><tbody>{data?.upcoming.length ? data.upcoming.map((schedule) => <tr key={schedule.id}><td className="font-semibold">{schedule.loan?.reference}</td><td>{(schedule.loan?.customer as { first_name?: string; last_name?: string } | undefined)?.first_name} {(schedule.loan?.customer as { last_name?: string } | undefined)?.last_name}</td><td>#{schedule.installment_no}</td><td>{date(schedule.due_date)}</td><td className="font-semibold">{money(schedule.total_due)}</td><td><StatusBadge status={schedule.status} /></td></tr>) : <tr><td colSpan={6} className="text-[10px] text-muted">No repayments due in the next seven days.</td></tr>}</tbody></table></div>
      <div className="mt-4 flex flex-wrap gap-2"><Link to="/admin/overdue" className="btn-outline !py-2.5 !text-[10.5px]">Open overdue queue</Link><button onClick={() => void downloadFile('/admin/reports/export/overdue', 'budget-s-overdue.csv')} className="btn-outline !py-2.5 !text-[10.5px]"><Download className="h-3.5 w-3.5" /> Export overdue</button></div>
    </div>
  )
}

export function AdminOverduePage() {
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({ queryKey: ['admin-overdue', page], queryFn: async () => (await api.get('/admin/collections/overdue', { params: { page } })).data as { schedules: Paginated<LoanSchedule>; summary: { overdue_instalments: number; overdue_loans: number; overdue_value: number; average_days_late: number } } })
  return (
    <div>
      <PageHeader title="Overdue loans" copy="A respectful, documented collections queue. No public shaming or harassment tactics." badge={<Badge tone="red" dot>{data?.summary.overdue_loans ?? 0} loans</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Overdue value', money(data?.summary.overdue_value ?? 0)], ['Overdue instalments', data?.summary.overdue_instalments ?? 0], ['Overdue loans', data?.summary.overdue_loans ?? 0], ['Avg days late', `${data?.summary.average_days_late ?? 0}`]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      {isLoading ? <TableSkeleton /> : !data?.schedules.data.length ? <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="No overdue instalments" copy="The current portfolio is not late on any scheduled instalment." /> : <><div className="table-wrap"><table className="data-table"><thead><tr><th>Loan</th><th>Customer</th><th>Instalment</th><th>Due</th><th>Amount</th><th>Paid</th><th>Contact</th></tr></thead><tbody>{data.schedules.data.map((schedule) => <tr key={schedule.id}><td className="font-semibold">{schedule.loan?.reference}</td><td>{(schedule.loan?.customer as { first_name?: string } | undefined)?.first_name} {(schedule.loan?.customer as { last_name?: string } | undefined)?.last_name}</td><td>#{schedule.installment_no}</td><td className="text-danger">{date(schedule.due_date)}</td><td className="font-semibold">{money(Number(schedule.total_due) - Number(schedule.amount_paid))}</td><td>{money(schedule.amount_paid)}</td><td>{(schedule.loan?.customer as { phone?: string } | undefined)?.phone}</td></tr>)}</tbody></table></div><Pagination page={data.schedules.current_page ?? 1} lastPage={data.schedules.last_page ?? 1} total={data.schedules.total} onPage={setPage} /></>}
      <Callout tone="info" title="Collections conduct">Messages are professional and private. The reminder engine does not contact third parties, scrape contact lists or publish customer information.</Callout>
    </div>
  )
}

export function AdminDepositsPage() {
  const [page, setPage] = useState(1)
  const { data } = useQuery({ queryKey: ['admin-deposits', page], queryFn: async () => (await api.get('/admin/security-deposits', { params: { page } })).data as { deposits: Paginated<SecurityDeposit>; summary: { held: number; pending: number; refunded: number } } })
  return (
    <div>
      <PageHeader title="Security deposits" copy="Refundable balances held separately from income. Never recognised as revenue." badge={<Badge tone="gold" dot>{money(data?.summary.held ?? 0)} held</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">{[['Held', money(data?.summary.held ?? 0)], ['Pending', money(data?.summary.pending ?? 0)], ['Refunded', money(data?.summary.refunded ?? 0)]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Reference</th><th>Customer</th><th>Loan</th><th>Required</th><th>Held</th><th>Status</th><th>Collected</th></tr></thead><tbody>{data?.deposits.data.map((deposit) => <tr key={deposit.id}><td className="font-semibold">{deposit.reference}</td><td>{deposit.customer?.first_name} {deposit.customer?.last_name}</td><td>{deposit.loan?.reference}</td><td>{money(deposit.amount_required)}</td><td className="font-bold">{money(deposit.amount_collected)}</td><td><StatusBadge status={deposit.status} /></td><td className="text-muted">{date(deposit.collected_at)}</td></tr>)}</tbody></table></div>
      <Pagination page={data?.deposits.current_page ?? 1} lastPage={data?.deposits.last_page ?? 1} total={data?.deposits.total} onPage={setPage} />
    </div>
  )
}

export function AdminInsurancePage() {
  const [page, setPage] = useState(1)
  const { data } = useQuery({ queryKey: ['admin-insurance', page], queryFn: async () => (await api.get('/admin/insurance', { params: { page } })).data as { data: Paginated<Record<string, unknown>>; summary: { active_policies: number; premiums: number; cover: number } } })
  return (
    <div>
      <PageHeader title="Insurance records" copy="Premiums, cover and policy state. Provider activation remains a Phase 2 integration." badge={<Badge tone="neutral">{data?.summary.active_policies ?? 0} active</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">{[['Active policies', data?.summary.active_policies ?? 0], ['Premiums', money(data?.summary.premiums ?? 0)], ['Cover', money(data?.summary.cover ?? 0)]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Policy</th><th>Loan</th><th>Customer</th><th>Premium</th><th>Cover</th><th>Status</th></tr></thead><tbody>{data?.data.data.map((record) => <tr key={String(record.id)}><td className="font-semibold">{String(record.policy_number ?? '—')}</td><td>{String((record.loan as { reference?: string } | undefined)?.reference ?? '—')}</td><td>{String((record.customer as { first_name?: string } | undefined)?.first_name ?? '')} {String((record.customer as { last_name?: string } | undefined)?.last_name ?? '')}</td><td>{money(String(record.premium_amount ?? 0))}</td><td>{money(String(record.cover_amount ?? 0))}</td><td><StatusBadge status={String(record.status ?? '')} /></td></tr>)}</tbody></table></div>
      <Pagination page={data?.data.current_page ?? 1} lastPage={data?.data.last_page ?? 1} total={data?.data.total} onPage={setPage} />
    </div>
  )
}

export function AdminGuarantorsPage() {
  const queryClient = useQueryClient(); const { toast } = useToast(); const [page, setPage] = useState(1)
  const { data } = useQuery({ queryKey: ['admin-guarantors', page], queryFn: async () => (await api.get('/admin/guarantors', { params: { page } })).data as { data: Paginated<Guarantor>; summary: { total: number; pending: number; verified: number } } })
  const review = async (guarantor: Guarantor, status: 'verified' | 'rejected') => {
    const note = status === 'rejected' ? window.prompt('Reason') : undefined
    if (status === 'rejected' && !note) return
    try { await api.post(`/admin/guarantors/${guarantor.id}/review`, { status, verification_notes: note }); toast('Guarantor review saved.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-guarantors'] }) } catch (error) { toast(apiErrorMessage(error), 'error') }
  }
  return (
    <div>
      <PageHeader title="Guarantors" copy="Consent, verification and loan linkage. A guarantor is not automatically a borrower." badge={<Badge tone="gold" dot>{data?.summary.pending ?? 0} pending</Badge>} />
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Guarantor</th><th>Customer</th><th>Relationship</th><th>Phone</th><th>Consent</th><th>Status</th><th /></tr></thead><tbody>{data?.data.data.map((guarantor) => <tr key={guarantor.id}><td className="font-semibold">{guarantor.full_name}</td><td>{guarantor.customer?.first_name} {guarantor.customer?.last_name}</td><td>{guarantor.relationship}</td><td>{guarantor.phone}</td><td className="text-muted">{date(guarantor.consent_at)}</td><td><StatusBadge status={guarantor.status} /></td><td>{guarantor.status === 'pending' && <div className="flex gap-1"><button onClick={() => void review(guarantor, 'verified')} className="rounded-full bg-emerald-soft px-2 py-1 text-[8px] font-bold text-emerald">Verify</button><button onClick={() => void review(guarantor, 'rejected')} className="rounded-full bg-danger/10 px-2 py-1 text-[8px] font-bold text-danger">Reject</button></div>}</td></tr>)}</tbody></table></div>
      <Pagination page={data?.data.current_page ?? 1} lastPage={data?.data.last_page ?? 1} total={data?.data.total} onPage={setPage} />
      <Callout tone="warning" title="Enforceability">Recording a guarantor does not create automatic liability. A separate enforceable agreement and proper consent are required.</Callout>
    </div>
  )
}

export function AdminReportsPage() {
  const { data: portfolio } = useQuery({ queryKey: ['admin-report-portfolio'], queryFn: async () => (await api.get('/admin/reports/portfolio')).data as Record<string, unknown> })
  const { data: trial } = useQuery({ queryKey: ['admin-trial'], queryFn: async () => (await api.get('/admin/reports/trial-balance')).data as { data: Array<Record<string, unknown>>; summary: { total_debit: number; total_credit: number; balanced: boolean } } })
  const summary = (portfolio?.summary ?? {}) as Record<string, number>
  return (
    <div>
      <PageHeader title="Reports" copy="Portfolio, collections and double-entry trial balance. Export the underlying records." badge={<Badge tone={trial?.summary.balanced ? 'green' : 'red'} dot>{trial?.summary.balanced ? 'Ledger balanced' : 'Ledger difference'}</Badge>} action={<button onClick={() => void downloadFile('/admin/reports/export/loans', 'budget-s-loans.csv')} className="btn-outline !py-2.5 !text-[10.5px]"><Download className="h-3.5 w-3.5" /> Loans CSV</button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Customers', String(summary.customers ?? 0)], ['Disbursed', money(summary.disbursed ?? 0)], ['Outstanding', money(summary.outstanding ?? 0)], ['Collected', money(summary.collected ?? 0)]].map(([label, value]) => <div key={label} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      <div className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]">
        <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Trial balance</p><p className="mt-1 text-[9px] text-muted">Debits must equal credits across all posted entries.</p><div className="mt-4 overflow-x-auto"><table className="data-table"><thead><tr><th>Code</th><th>Account</th><th>Type</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{trial?.data.map((account) => <tr key={String(account.id)}><td className="font-mono">{String(account.code)}</td><td>{String(account.name)}</td><td className="capitalize text-muted">{String(account.type)}</td><td>{money(String(account.debit_total ?? 0))}</td><td>{money(String(account.credit_total ?? 0))}</td></tr>)}</tbody><tfoot><tr className="bg-cream"><td colSpan={3} className="px-4 py-3 text-[10px] font-bold uppercase">Totals</td><td className="px-4 py-3 font-bold">{money(trial?.summary.total_debit ?? 0)}</td><td className="px-4 py-3 font-bold">{money(trial?.summary.total_credit ?? 0)}</td></tr></tfoot></table></div></div>
        <div className="space-y-4"><div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Exports</p><div className="mt-3 grid gap-2">{[['loans', 'Loan portfolio'], ['payments', 'Payments & receipts'], ['customers', 'Customer register'], ['overdue', 'Overdue instalments'], ['ledger', 'Ledger entries']].map(([type, label]) => <button key={type} onClick={() => void downloadFile(`/admin/reports/export/${type}`, `budget-s-${type}.csv`)} className="flex items-center justify-between rounded-lg border bg-cream/40 px-3 py-2.5 text-left text-[10.5px] font-semibold hover:border-emerald/30"><span>{label}</span><Download className="h-3.5 w-3.5 text-emerald" /></button>)}</div></div><Callout tone="info" title="Monthly portfolio">Interest earned: {money(summary.interest_earned ?? 0)} · Overdue value: {money(summary.overdue_value ?? 0)} · Deposits held: {money(summary.deposits_held ?? 0)}</Callout></div>
      </div>
    </div>
  )
}

export function AdminCommunicationsPage() {
  const queryClient = useQueryClient(); const { toast } = useToast()
  const { data } = useQuery({ queryKey: ['admin-communications'], queryFn: async () => (await api.get('/admin/communications')).data as { logs: Paginated<Record<string, unknown>>; templates: Array<{ id: number; key: string; channel: string; name: string; subject?: string; body: string; is_active: boolean }>; providers: Array<Record<string, unknown>>; delivery_mode: Record<string, string> } })
  const edit = async (template: { id: number; key: string; body: string; subject?: string }) => {
    const body = window.prompt('Template body', template.body)
    if (!body) return
    try { await api.put(`/admin/communications/templates/${template.id}`, { body }); toast('Template updated.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-communications'] }) } catch (error) { toast(apiErrorMessage(error), 'error') }
  }
  return (
    <div>
      <PageHeader title="Notifications & communications" copy="Templates, queued messages and explicit delivery modes. Unconfigured channels are never marked delivered." badge={<Badge tone="gold" dot>{data?.logs.total ?? 0} logs</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">{[['Email', data?.delivery_mode.email], ['SMS', data?.delivery_mode.sms], ['WhatsApp', data?.delivery_mode.whatsapp]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="mt-2 text-[11px] font-bold">{titleCase(String(value))}</p><p className="mt-1 text-[8.5px] text-muted">Delivery mode</p></div>)}</div>
      <div className="grid gap-4 xl:grid-cols-[.9fr_1.1fr]">
        <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Message templates</p><div className="mt-3 space-y-2">{data?.templates.map((template) => <button key={template.id} onClick={() => void edit(template)} className="flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left hover:bg-cream"><span><span className="text-[10px] font-semibold">{template.name}</span><span className="ml-2 text-[8px] text-muted">{template.channel} · {template.key}</span></span><span className="text-[9px] font-bold text-emerald">Edit</span></button>)}</div></div>
        <div className="table-wrap"><div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent communication log</p></div><table className="data-table"><thead><tr><th>Channel</th><th>Template</th><th>Recipient</th><th>Status</th><th>Queued</th></tr></thead><tbody>{data?.logs.data.map((log) => <tr key={String(log.id)}><td>{titleCase(String(log.channel))}</td><td className="text-[10px]">{String(log.template_key ?? '—')}</td><td>{String(log.recipient_masked)}</td><td><StatusBadge status={String(log.status)} /></td><td className="text-muted">{timeAgo(String(log.created_at))}</td></tr>)}</tbody></table></div>
      </div>
      <p className="mt-3 text-[9px] text-muted">Provider integrations are disabled until credentials and authorisations are provided. The log driver records a queued message, not a delivery confirmation.</p>
    </div>
  )
}

export function AdminSupportPage() {
  const queryClient = useQueryClient(); const { toast } = useToast(); const [tab, setTab] = useState('complaints')
  const { data } = useQuery({ queryKey: ['admin-support'], queryFn: async () => (await api.get('/admin/support')).data as { complaints: Paginated<Record<string, unknown>>; messages: Array<Record<string, unknown>>; summary: { open_complaints: number; new_messages: number; resolved: number } } })
  const updateComplaint = async (complaint: Record<string, unknown>) => {
    const status = window.prompt('Status: open, in_review, resolved, closed', String(complaint.status))
    if (!status) return
    const resolution = ['resolved', 'closed'].includes(status) ? window.prompt('Resolution summary') : undefined
    try { await api.put(`/admin/support/complaints/${complaint.id}`, { status, resolution }); toast('Complaint updated.', 'success'); await queryClient.invalidateQueries({ queryKey: ['admin-support'] }) } catch (error) { toast(apiErrorMessage(error), 'error') }
  }
  return (
    <div>
      <PageHeader title="Support desk" copy="Complaint tracking, contact messages and resolution records." badge={<Badge tone="red" dot>{data?.summary.open_complaints ?? 0} open</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">{[['Open complaints', data?.summary.open_complaints ?? 0], ['New messages', data?.summary.new_messages ?? 0], ['Resolved', data?.summary.resolved ?? 0]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.5rem] leading-none">{value}</p></div>)}</div>
      <Tabs active={tab} onChange={setTab} tabs={[{ key: 'complaints', label: 'Complaints', count: data?.complaints.total }, { key: 'messages', label: 'Contact messages', count: data?.messages.length }]} />
      {tab === 'complaints' ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Reference</th><th>Subject</th><th>Customer</th><th>Status</th><th>Created</th><th /></tr></thead><tbody>{data?.complaints.data.map((complaint) => <tr key={String(complaint.id)}><td className="font-semibold">{String(complaint.reference)}</td><td>{String(complaint.subject)}</td><td>{(complaint.customer as { first_name?: string } | undefined)?.first_name ?? String(complaint.name)}</td><td><StatusBadge status={String(complaint.status)} /></td><td className="text-muted">{date(String(complaint.created_at))}</td><td><button onClick={() => void updateComplaint(complaint)} className="text-[9px] font-bold text-emerald">Update</button></td></tr>)}</tbody></table></div> : <div className="surface divide-y">{data?.messages.map((message) => <div key={String(message.id)} className="p-4"><div className="flex justify-between gap-3"><p className="text-[11px] font-bold">{String(message.subject)}</p><StatusBadge status={String(message.status)} /></div><p className="mt-1 text-[9px] text-muted">{String(message.name)} · {String(message.email)} · {date(String(message.created_at))}</p><p className="mt-2 text-[10.5px] leading-5 text-muted">{String(message.message)}</p></div>)}</div>}
    </div>
  )
}

export function AdminAuditPage() {
  const [search, setSearch] = useState(''); const [page, setPage] = useState(1)
  const { data } = useQuery({ queryKey: ['admin-audit', page, search], queryFn: async () => (await api.get('/admin/audit-logs', { params: { page, search: search || undefined } })).data as { logs: Paginated<Record<string, unknown>>; actions: string[] } })
  return (
    <div>
      <PageHeader title="Audit logs" copy="Sensitive actions, decisions and changes with actor, time and request context." badge={<Badge tone="neutral">{data?.logs.total ?? 0} events</Badge>} />
      <div className="relative mb-4"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search action or description…" className="input !py-2.5 !pl-9 !text-[11.5px]" /></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Action</th><th>Description</th><th>User</th><th>IP</th><th>When</th></tr></thead><tbody>{data?.logs.data.map((log) => <tr key={String(log.id)}><td><Badge tone="neutral">{String(log.action)}</Badge></td><td className="max-w-md text-[10.5px]">{String(log.description ?? '—')}</td><td>{(log.user as { name?: string } | undefined)?.name ?? 'System'}</td><td className="font-mono text-[9px] text-muted">{String(log.ip_address ?? '—')}</td><td className="text-muted">{dateTime(String(log.created_at))}</td></tr>)}</tbody></table></div>
      <Pagination page={data?.logs.current_page ?? 1} lastPage={data?.logs.last_page ?? 1} total={data?.logs.total} onPage={setPage} />
    </div>
  )
}
