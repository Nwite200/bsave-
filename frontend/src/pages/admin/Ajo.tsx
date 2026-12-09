import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Users, X } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { AjoGroup } from '../../types'
import { Badge, PageHeader, TableSkeleton } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

export function AdminAjoPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState('pending_approval')
  const [busy, setBusy] = useState<number | null>(null)
  const query = useQuery({ queryKey: ['admin-ajo', status], queryFn: async () => (await api.get(`/admin/ajo-groups?status=${status}`)).data.data as AjoGroup[] })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-ajo'] })

  const approve = async (group: AjoGroup) => {
    setBusy(group.id)
    try { await api.post(`/admin/ajo-groups/${group.id}/approve`); toast('Ajo group approved. Schedule created.', 'success'); await refresh() }
    catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(null) }
  }

  const reject = async (group: AjoGroup) => {
    const reason = window.prompt('Reason for rejection')
    if (!reason) return
    setBusy(group.id)
    try { await api.post(`/admin/ajo-groups/${group.id}/reject`, { reason }); toast('Ajo group rejected.', 'success'); await refresh() }
    catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(null) }
  }

  return (
    <div>
      <PageHeader title="Ajo group savings" copy="Review member-formed groups before they activate. Approval creates the payout schedule." badge={<Badge tone="gold">Admin approval</Badge>} action={<select value={status} onChange={(e) => setStatus(e.target.value)} className="input !w-auto !py-2 !text-[11px]"><option value="pending_approval">Pending</option><option value="active">Active</option><option value="rejected">Rejected</option></select>} />
      {query.isLoading ? <TableSkeleton /> : !query.data?.length ? <div className="surface p-8 text-center text-[11px] text-muted">No groups in this state.</div> : (
        <div className="space-y-3">
          {query.data.map((group) => (
            <div key={group.id} className="surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2"><p className="text-[13px] font-bold">{group.name}</p><Badge tone={group.status === 'active' ? 'green' : group.status === 'rejected' ? 'red' : 'gold'}>{titleCase(group.status)}</Badge></div>
                  <p className="mt-1 text-[10px] text-muted">{group.reference} · {group.members.length}/{group.member_limit} members · {money(group.contribution_amount)} / {group.frequency} · starts {date(group.start_date)}</p>
                </div>
                {group.status === 'pending_approval' && (
                  <div className="flex gap-2"><button onClick={() => void approve(group)} disabled={busy === group.id} className="btn-primary !px-3 !py-2 !text-[10px]"><Check className="h-3 w-3" /> Approve</button><button onClick={() => void reject(group)} disabled={busy === group.id} className="btn-danger !px-3 !py-2 !text-[10px]"><X className="h-3 w-3" /> Reject</button></div>
                )}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-cream p-3"><p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.08em] text-muted"><Users className="h-3 w-3" /> Members & order</p><ol className="mt-1.5 space-y-1 text-[10px]">{group.members.map((member, index) => <li key={member.id} className="flex justify-between gap-2"><span>{index + 1}. {member.name}</span><span className="text-muted">{member.phone}</span></li>)}</ol></div>
                <div className="rounded-lg bg-cream p-3"><p className="text-[9px] font-bold uppercase tracking-[0.08em] text-muted">Payout schedule</p>{group.schedule.length ? <ul className="mt-1.5 space-y-1 text-[10px]">{group.schedule.map((cycle) => <li key={cycle.cycle} className="flex justify-between gap-2"><span>Cycle {cycle.cycle} · {date(cycle.date)}</span><span className="font-semibold">{cycle.recipient_name}</span></li>)}</ul> : <p className="mt-1.5 text-[10px] text-muted">Generated on approval.</p>}</div>
              </div>
              {group.status === 'rejected' && group.rejection_reason && <p className="mt-2 text-[9.5px] text-danger">Reason: {group.rejection_reason}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
