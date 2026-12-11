import { useDeferredValue, useMemo, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ChevronDown, Search, Wallet } from 'lucide-react'
import { api } from '../../lib/api'
import { cn, dateTime, money } from '../../lib/format'
import type { SandboxTransaction } from '../../types'
import { PageLoader } from '../../components/UI'
import { ReceiptSheet } from '../../components/ReceiptSheet'
import { transactionReceipt } from '../../lib/receiptData'
import type { ReceiptData } from '../../lib/receipt'

interface ActivityResponse {
  data: SandboxTransaction[]
  meta: { current_page: number; last_page: number; per_page: number; total: number; count: number }
  totals: { money_in: string; money_out: string; net: string }
}

const filters = [
  { key: 'all', label: 'All' },
  { key: 'in', label: 'Money in', direction: 'credit' as const },
  { key: 'out', label: 'Money out', direction: 'debit' as const },
  { key: 'bills', label: 'Bills', type: 'bill_payment' },
  { key: 'loans', label: 'Loan repayments', type: 'loan_repayment' },
  { key: 'transfers', label: 'Transfers', type: 'transfer_out' },
  { key: 'invest', label: 'VIP Investment', type: 'vip_investment' },
]

const labels: Record<string, string> = {
  deposit: 'Wallet funding', withdrawal: 'Withdrawal', transfer_in: 'Transfer received',
  transfer_out: 'Transfer sent', savings_in: 'Savings funding', savings_out: 'Savings withdrawal',
  loan_repayment: 'Loan repayment', bill_payment: 'Bill payment',
  vip_investment: 'VIP Investment', vip_return: 'VIP monthly return', vip_principal: 'VIP principal returned',
  payout_reversal: 'Withdrawal returned',
}

export function ActivityPage() {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [range, setRange] = useState('all')
  const deferredSearch = useDeferredValue(search)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)

  const from = useMemo(() => {
    const today = new Date()
    if (range === 'month') return new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10)
    if (range === 'week') return new Date(today.getTime() - 6 * 86400000).toISOString().slice(0, 10)
    if (range === '30d') return new Date(today.getTime() - 29 * 86400000).toISOString().slice(0, 10)
    return undefined
  }, [range])
  const active = filters.find((item) => item.key === filter) ?? filters[0]

  const activity = useInfiniteQuery({
    queryKey: ['activity', deferredSearch, filter, range],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const response = await api.get('/customer/banking/transactions', {
        params: {
          page: pageParam, per_page: 20,
          search: deferredSearch || undefined,
          direction: active.direction,
          type: active.type,
          from,
          to: from ? new Date().toISOString().slice(0, 10) : undefined,
        },
      })
      return response.data as ActivityResponse
    },
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  })

  const transactions = useMemo(() => activity.data?.pages.flatMap((page) => page.data) ?? [], [activity.data])
  const totals = activity.data?.pages[0]?.totals
  const groups = useMemo(() => {
    const map = new Map<string, SandboxTransaction[]>()
    for (const tx of transactions) {
      const key = tx.created_at ? new Date(tx.created_at).toDateString() : 'Unknown'
      map.set(key, [...(map.get(key) ?? []), tx])
    }
    return [...map.entries()]
  }, [transactions])

  if (activity.isLoading) return <PageLoader label="Loading transaction history" />

  return (
    <div className="space-y-3.5 pb-2">
      <header>
        <h1 className="text-[26px] font-extrabold leading-none tracking-[-0.035em]">How money moved.</h1>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">Every wallet credit, debit, bill, transfer, saving and repayment in one place.</p>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Money in</p><p className="mt-1 text-[13px] font-extrabold text-emerald">{money(totals?.money_in ?? 0)}</p></div>
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Money out</p><p className="mt-1 text-[13px] font-extrabold text-ink">{money(totals?.money_out ?? 0)}</p></div>
        <div className="app-card p-3"><p className="text-[8px] font-bold uppercase tracking-[0.08em] text-muted">Net</p><p className="mt-1 text-[13px] font-extrabold">{money(totals?.net ?? 0)}</p></div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search narration, name, reference" className="input !rounded-full !pl-10" />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-thin">
        {filters.map((item) => <button key={item.key} onClick={() => setFilter(item.key)} className={cn('shrink-0 rounded-full border px-3 py-2 text-[10px] font-bold transition', filter === item.key ? 'border-emerald bg-emerald text-white' : 'border-line bg-paper text-muted')}>{item.label}</button>)}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {[['all', 'All time'], ['month', 'This month'], ['30d', 'Last 30 days'], ['week', 'This week']].map(([key, label]) => (
          <button key={key} onClick={() => setRange(key)} className={cn('rounded-lg border px-2.5 py-1.5 text-[9px] font-bold', range === key ? 'border-emerald/30 bg-emerald-soft text-emerald-deep' : 'border-line bg-paper text-muted')}>{label}</button>
        ))}
      </div>

      {!transactions.length ? (
        <div className="app-card p-8 text-center"><Wallet className="mx-auto h-6 w-6 text-muted" /><p className="mt-2 text-[12px] font-bold">No transactions found</p><p className="mt-1 text-[10px] text-muted">Try a different filter or date range.</p></div>
      ) : (
        <div className="space-y-3">
          {groups.map(([day, items]) => (
            <section key={day} className="app-card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line/70 px-4 py-2.5"><CalendarDays className="h-3.5 w-3.5 text-muted" /><p className="text-[10px] font-bold text-muted">{day}</p><span className="text-[8px] text-muted">· {items.length} entries</span></div>
              <ul className="divide-y divide-line/60">
                {items.map((transaction) => {
                  const credit = transaction.direction === 'credit'
                  return (
                    <li key={transaction.id}>
                      <button onClick={() => { setReceipt(transactionReceipt(transaction)); setReceiptOpen(true) }} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-cream/60">
                        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', credit ? 'bg-emerald-soft text-emerald' : 'bg-[#fff0e6] text-[#c2560f]')}>
                          {credit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11.5px] font-semibold">{labels[transaction.type] ?? transaction.type.replaceAll('_', ' ')}</span>
                          <span className="block truncate text-[9px] text-muted">{transaction.counterparty_name || transaction.narration || transaction.reference}</span>
                          <span className="block text-[8px] text-muted">{dateTime(transaction.created_at)}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cn('block text-[11.5px] font-bold', credit ? 'text-emerald' : 'text-ink')}>{credit ? '+' : '−'}{money(transaction.amount)}</span>
                          <span className="block text-[8px] text-muted">Bal {money(transaction.balance_after)}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {activity.hasNextPage && (
            <button onClick={() => void activity.fetchNextPage()} disabled={activity.isFetchingNextPage} className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-paper py-3 text-[10.5px] font-bold text-ink disabled:opacity-50">
              {activity.isFetchingNextPage ? 'Loading…' : <>Load more <ChevronDown className="h-3.5 w-3.5" /></>}
            </button>
          )}
        </div>
      )}

      <p className="text-center text-[9px] leading-4 text-muted">Sandbox wallet records. Tap any entry to share its receipt.</p>
      <ReceiptSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={receipt} />
    </div>
  )
}
