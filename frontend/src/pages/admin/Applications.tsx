import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, Download, FileText, Search, XCircle } from 'lucide-react'
import { api, apiErrorMessage, downloadFile } from '../../lib/api'
import { date, dateTime, money, percent, titleCase } from '../../lib/format'
import type { Customer, CustomerDocument, LoanApplication, Paginated } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageHeader, PageLoader, Pagination, Spinner, StatusBadge, TableSkeleton } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

interface ApplicationPage { applications: Paginated<LoanApplication>; summary: { pending: number; approved: number; rejected: number; value_pending: number } }

export function AdminApplicationsPage() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['admin-applications', params.toString()],
    queryFn: async () => (await api.get('/admin/applications', { params: Object.fromEntries(params) })).data as ApplicationPage,
  })

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value); else next.delete(key)
    next.delete('page'); setParams(next)
  }

  return (
    <div>
      <PageHeader title="Applications" copy="Review files, verify affordability and apply maker-checker approval controls." badge={<Badge tone="gold" dot>{data?.summary.pending ?? 0} pending</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Pending review" value={String(data?.summary.pending ?? 0)} />
        <Stat label="Approved / awaiting" value={String(data?.summary.approved ?? 0)} />
        <Stat label="Rejected" value={String(data?.summary.rejected ?? 0)} />
        <Stat label="Value pending" value={money(data?.summary.value_pending ?? 0)} />
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setFilter('search', search) }} placeholder="Search reference or customer…" className="input !py-2.5 !pl-9 !text-[11.5px]" /></div>
        <select value={params.get('status') ?? ''} onChange={(e) => setFilter('status', e.target.value)} className="input !w-auto !py-2.5 !text-[11px]"><option value="">All statuses</option><option value="pending">Pending</option><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="awaiting_acceptance">Awaiting acceptance</option><option value="rejected">Rejected</option></select>
        <select value={params.get('category') ?? ''} onChange={(e) => setFilter('category', e.target.value)} className="input !w-auto !py-2.5 !text-[11px]"><option value="">All types</option><option value="personal">Personal</option><option value="business">Business</option></select>
      </div>
      {isLoading ? <TableSkeleton /> : !data?.applications.data.length ? <EmptyState icon={<FileText className="h-5 w-5" />} title="No applications match" copy="Adjust the filters or wait for new submissions." /> : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Reference</th><th>Customer</th><th>Product</th><th>Principal</th><th>Monthly</th><th>Status</th><th>Submitted</th><th /></tr></thead>
              <tbody>{data.applications.data.map((application) => (
                <tr key={application.id}>
                  <td><Link to={`/admin/applications/${application.id}`} className="font-semibold text-emerald">{application.reference}</Link>{application.is_test && <Badge tone="gold" className="ml-2">Test</Badge>}</td>
                  <td><p className="font-semibold">{application.customer?.first_name} {application.customer?.last_name}</p><p className="text-[9px] text-muted">{(application.customer as Customer | undefined)?.reference}</p></td>
                  <td>{application.product_name}</td><td className="font-semibold">{money(application.principal)}</td><td>{money(application.monthly_instalment)}</td><td><StatusBadge status={application.status} /></td><td className="text-muted">{date(application.created_at)}</td>
                  <td><Link to={`/admin/applications/${application.id}`} className="text-[10px] font-bold text-emerald">Review</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={data.applications.current_page ?? 1} lastPage={data.applications.last_page ?? 1} total={data.applications.total} onPage={(next) => { const p = new URLSearchParams(params); p.set('page', String(next)); setParams(p) }} />
        </>
      )}
    </div>
  )
}

export function AdminApplicationDetailPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission, user } = useAuth()
  const [modal, setModal] = useState<'approve' | 'reject' | 'info' | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['admin-application', id], queryFn: async () => (await api.get(`/admin/applications/${id}`)).data as { data: LoanApplication; affordability: { instalment_to_income_percent: number | null; note: string }; history: LoanApplication[] } })

  if (isLoading || !data) return <PageLoader label="Loading application" />
  const application = data.data
  const customer = application.customer as Customer | undefined
  const pending = ['submitted', 'pending_kyc', 'under_review', 'info_required'].includes(application.status)

  const action = async (type: 'approve' | 'reject' | 'info') => {
    setBusy(true)
    try {
      if (type === 'approve') await api.post(`/admin/applications/${application.id}/approve`, { notes: note })
      if (type === 'reject') await api.post(`/admin/applications/${application.id}/reject`, { reason: note })
      if (type === 'info') await api.post(`/admin/applications/${application.id}/request-info`, { message: note })
      toast(type === 'approve' ? 'Application approved.' : type === 'reject' ? 'Application rejected.' : 'Customer notified.', 'success')
      setModal(null); setNote('')
      await queryClient.invalidateQueries({ queryKey: ['admin-application', id] })
      await queryClient.invalidateQueries({ queryKey: ['admin-applications'] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/admin/applications" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Applications</Link>
      <PageHeader title={application.reference} copy={`${application.product_name} · submitted ${dateTime(application.submitted_at ?? application.created_at)}`} badge={<><StatusBadge status={application.status} />{application.is_test && <Badge tone="gold">Simulation</Badge>}</>} action={pending ? <><button onClick={() => setModal('info')} className="btn-outline !py-2.5 !text-[10.5px]">Request info</button>{hasPermission('applications.approve') && <><button onClick={() => setModal('reject')} className="btn-outline !py-2.5 !text-[10.5px] !text-danger">Reject</button><button onClick={() => setModal('approve')} className="btn-dark !py-2.5 !text-[10.5px]">Approve</button></>}</> : undefined} />

      <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
        <div className="space-y-4">
          <div className="surface p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Requested principal</p><p className="display mt-1 text-[2.4rem] leading-none">{money(application.principal)}</p><p className="mt-1 text-[10px] text-muted">{application.duration_months} months · {titleCase(application.category)} · {money(application.monthly_instalment)} monthly</p></div>
              <div className="rounded-lg bg-cream p-3 text-[10px]"><p className="text-muted">Instalment / income</p><p className="mt-1 text-[14px] font-bold">{data.affordability.instalment_to_income_percent !== null ? percent(data.affordability.instalment_to_income_percent) : '—'}</p><p className="mt-0.5 text-[8px] text-muted">Indicative only</p></div>
            </div>
            <div className="mt-5 grid gap-2 sm:grid-cols-3">{[['Interest', application.interest_amount], ['Insurance', application.insurance_amount], ['Annual charge', application.annual_charge_amount], ['Total repayment', application.total_repayment], ['Refundable deposit', application.security_deposit_amount], ['Net disbursement', application.net_disbursement]].map(([label, value]) => <div key={label} className="rounded-lg border bg-cream/40 p-3"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[11px] font-bold">{money(value)}</p></div>)}</div>
            <div className="mt-4 rounded-lg border-l-2 border-emerald bg-cream/50 p-3"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">Purpose</p><p className="mt-1 text-[10.5px] leading-5">{application.purpose}</p></div>
          </div>

          <div className="surface overflow-hidden">
            <div className="border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Customer file</p></div>
            <div className="p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {[['Customer', customer?.full_name ?? `${customer?.first_name ?? ''} ${customer?.last_name ?? ''}`], ['Reference', customer?.reference], ['Phone', customer?.phone], ['Email', customer?.email], ['Employment', titleCase(customer?.employment_type)], ['Monthly income', money(customer?.monthly_income)], ['Employer', customer?.employer_name], ['Credit score', customer?.credit_score ?? '—']].map(([label, value]) => <div key={label} className="flex justify-between border-b py-2 text-[10.5px] last:border-0"><span className="text-muted">{label}</span><span className="text-right font-semibold">{value ?? '—'}</span></div>)}
              </div>
              <div className="mt-4 flex flex-wrap gap-2"><Link to={`/admin/customers/${customer?.id}`} className="btn-outline !py-2 !text-[10px]">Open customer</Link><Link to={`/admin/kyc/${customer?.id}`} className="btn-outline !py-2 !text-[10px]">KYC record</Link><span className="inline-flex items-center gap-1 rounded-full bg-cream px-3 py-2 text-[9px] font-semibold">KYC: {titleCase(customer?.kyc_status)}</span></div>
              <div className="mt-5 border-t pt-4"><p className="mb-2 text-[9px] font-bold uppercase tracking-[0.12em] text-muted">Documents</p><div className="space-y-2">{customer?.documents?.length ? customer.documents.map((document: CustomerDocument) => <div key={document.id} className="flex items-center gap-2 rounded-lg border px-3 py-2"><FileText className="h-3.5 w-3.5 text-emerald" /><span className="flex-1 text-[10px]">{titleCase(document.type)} · {titleCase(document.status)}</span><button onClick={() => void downloadFile(`/admin/kyc/documents/${document.id}/download`, document.original_name)} className="text-muted hover:text-emerald"><Download className="h-3.5 w-3.5" /></button></div>) : <p className="text-[10px] text-muted">No documents uploaded.</p>}</div></div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Decision trail</p>
            <div className="mt-4 space-y-3">
              <div className="flex gap-3"><span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-soft text-emerald"><CheckCircle2 className="h-3 w-3" /></span><div><p className="text-[10.5px] font-semibold">Submitted</p><p className="text-[9px] text-muted">{dateTime(application.submitted_at ?? application.created_at)}</p></div></div>
              {application.approvals?.map((approval) => <div key={approval.id} className="flex gap-3"><span className={`grid h-6 w-6 place-items-center rounded-full ${approval.decision === 'approved' ? 'bg-emerald-soft text-emerald' : 'bg-danger/10 text-danger'}`}>{approval.decision === 'approved' ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}</span><div><p className="text-[10.5px] font-semibold">{titleCase(approval.decision)} by {approval.approver?.name}</p><p className="text-[9px] text-muted">{dateTime(approval.decided_at)}</p>{approval.notes && <p className="mt-1 text-[9px] text-muted">{approval.notes}</p>}</div></div>)}
              {application.assigned_officer_id === user?.id && pending && <Callout tone="warning">Maker-checker: you are the assigned officer on this file and cannot approve it yourself.</Callout>}
            </div>
          </div>
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Pricing snapshot</p><p className="mt-2 text-[9px] leading-4 text-muted">Captured at submission. Later product edits cannot rewrite this file.</p><pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-ink p-3 text-[8.5px] leading-4 text-white/70">{JSON.stringify(application.pricing_snapshot, null, 2)}</pre></div>
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Application history</p><div className="mt-3 space-y-2">{data.history?.length ? data.history.map((item) => <Link key={item.id} to={`/admin/applications/${item.id}`} className="flex items-center justify-between rounded-lg bg-cream px-3 py-2 text-[10px]"><span>{item.reference}</span><span className="font-semibold">{money(item.principal)}</span></Link>) : <p className="text-[10px] text-muted">No prior applications.</p>}</div></div>
        </div>
      </div>

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === 'approve' ? 'Approve application' : modal === 'reject' ? 'Reject application' : 'Request more information'} footer={<><button onClick={() => setModal(null)} className="btn-outline">Cancel</button><button onClick={() => modal && void action(modal)} disabled={busy} className={modal === 'reject' ? 'btn-danger' : 'btn-dark'}>{busy ? <Spinner /> : modal === 'approve' ? 'Confirm approval' : modal === 'reject' ? 'Reject' : 'Send request'}</button></>}>
        <p className="text-[11px] leading-5 text-muted">{modal === 'approve' ? 'Approval moves the file to customer acceptance. A different officer must later disburse it, and live release is blocked until the regulatory gate is satisfied.' : modal === 'reject' ? 'The reason is recorded in the approval trail and shown to the customer.' : 'This moves the application to ‘information required’ and notifies the customer.'}</p>
        <Field label={modal === 'approve' ? 'Approval notes (optional)' : modal === 'reject' ? 'Rejection reason' : 'What do you need?'} className="mt-4"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} required={modal !== 'approve'} className="input resize-none" /></Field>
      </Modal>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p><p className="display mt-2 text-[1.7rem] leading-none">{value}</p></div>
}
