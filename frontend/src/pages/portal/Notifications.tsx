import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck, Inbox } from 'lucide-react'
import { api } from '../../lib/api'
import { timeAgo, titleCase } from '../../lib/format'
import type { NotificationItem, Paginated } from '../../types'
import { Badge, EmptyState, PageHeader, PageLoader } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

export function NotificationsPage() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const { data, isLoading } = useQuery({
    queryKey: ['notifications', filter],
    queryFn: async () => (await api.get('/notifications', { params: { unread: filter === 'unread' ? 1 : undefined, per_page: 50 } })).data as { data: Paginated<NotificationItem>; unread: number },
  })

  const markAll = async () => {
    await api.post('/notifications/read-all')
    toast('All notifications marked as read.', 'success')
    await queryClient.invalidateQueries({ queryKey: ['notifications'] })
  }

  const mark = async (id: string) => {
    await api.post(`/notifications/${id}/read`)
    await queryClient.invalidateQueries({ queryKey: ['notifications'] })
  }

  return (
    <div>
      <PageHeader title="Notifications" copy="Application decisions, repayment reminders, receipts and support updates." badge={<Badge tone={data?.unread ? 'gold' : 'neutral'}>{data?.unread ?? 0} unread</Badge>} action={<button onClick={() => void markAll()} className="btn-outline !py-2.5 !text-[10.5px]"><CheckCheck className="h-3.5 w-3.5" /> Mark all read</button>} />
      <div className="mb-4 flex gap-2">{(['all', 'unread'] as const).map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-full border px-3 py-1.5 text-[10px] font-bold ${filter === item ? 'border-emerald bg-emerald text-white' : 'bg-paper text-muted'}`}>{titleCase(item)}</button>)}</div>
      {isLoading ? <PageLoader /> : !data?.data.data.length ? <EmptyState icon={<Inbox className="h-5 w-5" />} title="Nothing here" copy="New activity will appear in this inbox." /> : (
        <div className="surface overflow-hidden divide-y">
          {data.data.data.map((item) => (
            <div key={item.id} className={`flex gap-3 px-5 py-4 ${!item.read_at ? 'bg-emerald-soft/20' : ''}`}>
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cream text-emerald"><Bell className="h-3.5 w-3.5" /></span>
              <div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><p className="text-[12px] font-bold">{item.title}</p><span className="shrink-0 text-[9px] text-muted">{timeAgo(item.created_at)}</span></div><p className="mt-1 text-[10.5px] leading-5 text-muted">{item.body}</p><div className="mt-2 flex items-center gap-2"><Badge tone="neutral">{titleCase(item.type)}</Badge>{!item.read_at && <button onClick={() => void mark(item.id)} className="text-[9px] font-bold text-emerald">Mark read</button>}</div></div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
