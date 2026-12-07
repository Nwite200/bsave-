import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Inbox, Search } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, titleCase } from '../../lib/format'
import { Badge, PageHeader, Pagination, TableSkeleton } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

interface Lead {
  id: number
  reference: string
  name: string
  phone: string
  email: string
  interest_type: string
  preferred_contact: string
  consent: boolean
  source_page?: string
  summary?: string
  status: string
  created_at: string
  assignee?: { id: number; name: string }
}
interface LeadData {
  leads: { data: Lead[]; current_page: number; last_page: number; total: number }
  summary: { new: number; contacted: number; qualified: number; converted: number; today: number }
  staff: Array<{ id: number; name: string }>
}

export function AdminLeadsPage() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({
    queryKey: ['admin-leads', status, search, page],
    queryFn: async () => (await api.get('/admin/leads', { params: { status: status || undefined, search: search || undefined, page } })).data as LeadData,
  })

  const update = async (lead: Lead, payload: Record<string, unknown>) => {
    try {
      await api.put(`/admin/leads/${lead.id}`, payload)
      toast('Lead updated.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['admin-leads'] })
    } catch (error) {
      toast(apiErrorMessage(error), 'error')
    }
  }

  return (
    <div>
      <PageHeader
        title="AI leads"
        copy="Enquiries captured by Sandra with explicit consent, source page and conversation context."
        badge={<Badge tone="gold" dot>{data?.summary.new ?? 0} new</Badge>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {([['New', data?.summary.new], ['Contacted', data?.summary.contacted], ['Qualified', data?.summary.qualified], ['Converted', data?.summary.converted], ['Today', data?.summary.today]] as const).map(([label, value]) => (
          <div key={label} className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p><p className="display mt-2 text-[1.6rem] leading-none">{value ?? 0}</p></div>
        ))}
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search name, phone, email or reference…" className="input !py-2.5 !pl-9 !text-[11.5px]" /></div>
        <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }} className="input !w-auto !py-2.5 !text-[11px]"><option value="">All leads</option><option value="new">New</option><option value="contacted">Contacted</option><option value="qualified">Qualified</option><option value="converted">Converted</option><option value="closed">Closed</option></select>
      </div>
      {isLoading ? <TableSkeleton /> : !data?.leads.data.length ? (
        <div className="surface flex flex-col items-center py-14"><Inbox className="h-6 w-6 text-muted" /><p className="mt-3 text-[12px] font-semibold">No leads yet</p><p className="mt-1 text-[10px] text-muted">Sandra will add consented enquiries here.</p></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Reference</th><th>Prospect</th><th>Interest</th><th>Source</th><th>Preferred</th><th>Status</th><th>Assigned</th><th>Received</th></tr></thead>
              <tbody>{data.leads.data.map((lead) => (
                <tr key={lead.id}>
                  <td className="font-semibold">{lead.reference}</td>
                  <td><p className="font-semibold">{lead.name}</p><p className="text-[9px] text-muted">{lead.phone} · {lead.email}</p></td>
                  <td><Badge tone="neutral">{titleCase(lead.interest_type)}</Badge>{lead.consent && <p className="mt-1 text-[8px] text-emerald">Consent recorded</p>}</td>
                  <td className="max-w-[150px] truncate text-[9px] text-muted">{lead.source_page ?? 'Website'}</td>
                  <td className="text-[10px]">{titleCase(lead.preferred_contact)}</td>
                  <td>
                    <select value={lead.status} onChange={(event) => void update(lead, { status: event.target.value })} className="rounded-full border bg-cream px-2 py-1 text-[9px] font-bold">
                      {['new', 'contacted', 'qualified', 'converted', 'closed'].map((option) => <option key={option} value={option}>{titleCase(option)}</option>)}
                    </select>
                  </td>
                  <td>
                    <select value={lead.assignee?.id ?? ''} onChange={(event) => void update(lead, { assigned_to: event.target.value ? Number(event.target.value) : null })} className="rounded-full border bg-white px-2 py-1 text-[9px]">
                      <option value="">Unassigned</option>
                      {data.staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                    </select>
                  </td>
                  <td className="text-muted">{dateTime(lead.created_at)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={data.leads.current_page} lastPage={data.leads.last_page} total={data.leads.total} onPage={setPage} />
        </>
      )}
      <p className="mt-3 text-[9px] text-muted">Leads contain only consented contact details and enquiry context. BVN, NIN, passwords and financial documents are never collected by the public assistant.</p>
    </div>
  )
}
