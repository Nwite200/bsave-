import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, Download, FileText, Search, ShieldAlert, ShieldCheck } from 'lucide-react'
import { api, apiErrorMessage, downloadFile } from '../../lib/api'
import { date, titleCase } from '../../lib/format'
import type { Customer, CustomerDocument, Paginated } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageHeader, PageLoader, Pagination, Spinner, StatusBadge, TableSkeleton } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

interface KycIndex { customers: Paginated<Customer>; documents_pending: Array<CustomerDocument & { customer: Partial<Customer> }>; summary: { pending: number; verified: number; rejected: number; documents_pending: number } }

export function AdminKycPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({ queryKey: ['admin-kyc', page, search], queryFn: async () => (await api.get('/admin/kyc', { params: { page, search: search || undefined } })).data as KycIndex })

  return (
    <div>
      <PageHeader title="KYC verification" copy="Review identity documents and record a clear basis for every decision. Provider checks remain separately labelled." badge={<Badge tone="gold" dot>{data?.summary.pending ?? 0} pending</Badge>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[['Pending', data?.summary.pending ?? 0], ['Verified', data?.summary.verified ?? 0], ['Rejected', data?.summary.rejected ?? 0], ['Documents waiting', data?.summary.documents_pending ?? 0]].map(([label, value]) => <div key={label as string} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label as string}</p><p className="display mt-2 text-[1.8rem] leading-none">{value as number}</p></div>)}
      </div>
      <div className="mb-4 relative"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search name, reference or phone…" className="input !py-2.5 !pl-9 !text-[11.5px]" /></div>
      {isLoading ? <TableSkeleton /> : !data?.customers.data.length ? <EmptyState icon={<ShieldCheck className="h-5 w-5" />} title="No KYC records in this queue" /> : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Customer</th><th>Reference</th><th>Phone</th><th>KYC status</th><th>Provider checks</th><th>Submitted</th><th /></tr></thead>
              <tbody>{data.customers.data.map((customer) => <tr key={customer.id}>
                <td className="font-semibold">{customer.first_name} {customer.last_name}</td><td className="text-muted">{customer.reference}</td><td>{customer.phone}</td><td><StatusBadge status={customer.kyc_status} /></td>
                <td><Badge tone="gold">{titleCase(String(customer.kycRecord?.nin_status ?? 'awaiting_provider'))}</Badge></td><td className="text-muted">{date(customer.created_at)}</td>
                <td><Link to={`/admin/kyc/${customer.id}`} className="text-[10px] font-bold text-emerald">Review</Link></td>
              </tr>)}</tbody>
            </table>
          </div>
          <Pagination page={data.customers.current_page ?? 1} lastPage={data.customers.last_page ?? 1} total={data.customers.total} onPage={setPage} />
        </>
      )}
      <div className="mt-4"><Callout tone="info" title="Provider integrations are disabled">NIN, BVN and liveness checks remain in “awaiting provider” state until an eligible, authorised integration is configured. A manual document review is recorded as exactly that — it does not claim a database response.</Callout></div>
    </div>
  )
}

export function AdminKycDetailPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission } = useAuth()
  const [modal, setModal] = useState<'verify' | 'reject' | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['admin-kyc-detail', id], queryFn: async () => (await api.get(`/admin/kyc/${id}`)).data.data as Customer })

  if (isLoading || !data) return <PageLoader label="Loading KYC file" />
  const record = data.kycRecord as Record<string, unknown> | undefined

  const reviewDocument = async (document: CustomerDocument, status: 'verified' | 'rejected') => {
    const review_notes = status === 'rejected' ? window.prompt('Reason for rejection') : undefined
    if (status === 'rejected' && !review_notes) return
    try {
      await api.post(`/admin/kyc/documents/${document.id}/review`, { status, review_notes })
      toast(`Document ${status}.`, 'success')
      await queryClient.invalidateQueries({ queryKey: ['admin-kyc-detail', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') }
  }

  const decide = async () => {
    setBusy(true)
    try {
      if (modal === 'verify') await api.post(`/admin/kyc/${data.id}/verify`, { notes: note })
      else await api.post(`/admin/kyc/${data.id}/reject`, { reason: note })
      toast(modal === 'verify' ? 'KYC verified.' : 'KYC rejected and customer notified.', 'success')
      setModal(null); setNote('')
      await queryClient.invalidateQueries({ queryKey: ['admin-kyc-detail', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/admin/kyc" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> KYC queue</Link>
      <PageHeader title={`${data.first_name} ${data.last_name}`} copy={`${data.reference} · ${data.phone} · ${data.email}`} badge={<><StatusBadge status={data.kyc_status} /><Badge tone="neutral">Manual document review</Badge></>} action={hasPermission('kyc.review') && data.kyc_status !== 'verified' ? <><button onClick={() => setModal('reject')} className="btn-outline !py-2.5 !text-[10.5px] !text-danger">Reject</button><button onClick={() => setModal('verify')} className="btn-dark !py-2.5 !text-[10.5px]">Verify KYC</button></> : undefined} />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_.7fr]">
        <div className="space-y-4">
          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Submitted documents</p>
            <div className="mt-4 space-y-2">{data.documents?.length ? data.documents.map((document) => <div key={document.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3"><FileText className="h-4 w-4 text-emerald" /><div className="min-w-0 flex-1"><p className="text-[11px] font-semibold">{titleCase(document.type)}</p><p className="truncate text-[9px] text-muted">{document.original_name} · {date(document.created_at)}</p>{document.review_notes && <p className="mt-0.5 text-[9px] text-danger">{document.review_notes}</p>}</div><StatusBadge status={document.status} /><button onClick={() => void downloadFile(`/admin/kyc/documents/${document.id}/download`, document.original_name)} className="text-muted hover:text-emerald"><Download className="h-3.5 w-3.5" /></button>{document.status === 'pending' && hasPermission('kyc.review') && <div className="flex gap-1"><button onClick={() => void reviewDocument(document, 'verified')} className="rounded-full bg-emerald-soft px-2 py-1 text-[8px] font-bold text-emerald">Verify</button><button onClick={() => void reviewDocument(document, 'rejected')} className="rounded-full bg-danger/10 px-2 py-1 text-[8px] font-bold text-danger">Reject</button></div>}</div>) : <p className="text-[11px] text-muted">No documents uploaded.</p>}</div>
            <div className="mt-4 border-t pt-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">Checklist</p><div className="mt-2 grid gap-2 sm:grid-cols-3">{[['government_id', 'Govt ID'], ['proof_of_address', 'Address proof'], ['selfie', 'Selfie']].map(([type, label]) => { const doc = data.documents?.find((item) => item.type === type); return <div key={type} className={`rounded-lg border p-2.5 text-[9.5px] ${doc?.status === 'verified' ? 'border-emerald/25 bg-emerald-soft/40' : ''}`}><p className="font-semibold">{label}</p><p className="mt-0.5 text-muted">{doc ? titleCase(doc.status) : 'Missing'}</p></div> })}</div></div>
          </div>
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Provider verification state</p><div className="mt-3 space-y-2 text-[10px]">{[['NIN', record?.nin_status], ['BVN', record?.bvn_status], ['Liveness', record?.liveness_status], ['Address', record?.address_status]].map(([label, value]) => <div key={label as string} className="flex justify-between"><span className="text-muted">{label as string}</span><Badge tone="gold">{titleCase(String(value ?? 'awaiting_provider'))}</Badge></div>)}</div><p className="mt-3 text-[9px] leading-4 text-muted">{String(record?.review_notes ?? 'Provider checks are not active. Manual review is a separate control.')}</p></div>
        </div>
        <div className="space-y-4">
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Customer profile</p><div className="mt-3 space-y-2 text-[10.5px]">{[['Date of birth', date(data.date_of_birth)], ['Gender', titleCase(data.gender)], ['Employment', titleCase(data.employment_type)], ['Monthly income', data.monthly_income], ['Address', data.addresses?.[0] ? `${data.addresses[0].line1}, ${data.addresses[0].city}` : '—']].map(([label, value]) => <div key={label} className="flex justify-between gap-3 border-b py-2 last:border-0"><span className="text-muted">{label}</span><span className="text-right font-semibold">{value}</span></div>)}</div></div>
          <div className="surface p-5"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Data protection</p><div className="mt-3 space-y-2 text-[9.5px] leading-4 text-muted"><p className="flex gap-2"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald" /> Full NIN/BVN values are not exposed in this view.</p><p className="flex gap-2"><ShieldAlert className="h-3.5 w-3.5 shrink-0 text-gold" /> Only review what is necessary for the decision.</p><p className="flex gap-2"><CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald" /> Access and decisions are audit logged.</p></div></div>
          <div className="rounded-[1.1rem] border border-gold/25 bg-gold-soft/50 p-5"><p className="text-[10.5px] font-bold">Verification standard</p><p className="mt-1.5 text-[9.5px] leading-4 text-muted">All three required documents must be verified before KYC can be approved. The platform does not fabricate a provider response.</p></div>
        </div>
      </div>

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === 'verify' ? 'Verify customer KYC' : 'Reject KYC'} footer={<><button onClick={() => setModal(null)} className="btn-outline">Cancel</button><button onClick={() => void decide()} disabled={busy} className={modal === 'reject' ? 'btn-danger' : 'btn-dark'}>{busy ? <Spinner /> : modal === 'verify' ? 'Confirm verification' : 'Reject KYC'}</button></>}>
        <p className="text-[11px] leading-5 text-muted">{modal === 'verify' ? 'This records a manual document review. It does not claim a BVN/NIN database check. Provider checks remain separately tracked.' : 'The customer receives the reason and can resubmit.'}</p>
        <Field label={modal === 'verify' ? 'Review notes' : 'Reason'} className="mt-4"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} required={modal === 'reject'} className="input resize-none" /></Field>
      </Modal>
    </div>
  )
}
