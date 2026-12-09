import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer, Receipt } from 'lucide-react'
import { api } from '../../lib/api'
import { date, dateTime, money, titleCase } from '../../lib/format'
import type { Paginated, Payment } from '../../types'
import { Badge, EmptyState, Modal, PageHeader, StatusBadge, TableSkeleton } from '../../components/UI'

interface ReceiptData {
  receipt_number: string
  payment_reference: string
  paid_at: string
  amount: string
  method: string
  status: string
  loan_reference: string
  customer_name: string
  customer_reference: string
  allocations: Record<string, string>
  issuer: { name: string; note: string }
}

export function RepaymentsPage() {
  const [receiptId, setReceiptId] = useState<number | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['customer-payments'],
    queryFn: async () => (await api.get('/customer/payments?per_page=30')).data as Paginated<Payment>,
  })

  return (
    <div>
      <PageHeader title="Repayments" copy="Confirmed payments only. Every entry has a receipt and traces to an immutable ledger posting." badge={<Badge tone="neutral">{data?.total ?? 0} payments</Badge>} />
      {isLoading ? <TableSkeleton /> : !data?.data.length ? <EmptyState icon={<Receipt className="h-5 w-5" />} title="No payments recorded" copy="Once a repayment is confirmed by an authorised channel, it appears here with a receipt." /> : (
        <div className="space-y-2.5">
          {data.data.map((payment) => (
            <button key={payment.id} onClick={() => setReceiptId(payment.id)} className="app-card block w-full p-4 text-left transition active:scale-[0.995]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-mono text-[10.5px] font-bold">{payment.receipt_number ?? payment.reference}</p>
                  <p className="mt-0.5 text-[9px] text-muted">{payment.loan?.reference ?? 'Loan repayment'}</p>
                </div>
                <StatusBadge status={payment.status} />
              </div>
              <p className="mt-2 text-[20px] font-extrabold tracking-[-0.03em]">{money(payment.amount)}</p>
              <div className="mt-2 flex items-center justify-between border-t border-line/70 pt-2.5 text-[9.5px]">
                <span className="capitalize text-muted">{titleCase(payment.method)} · {date(payment.paid_at, { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                <span className="font-bold text-emerald">Open receipt →</span>
              </div>
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 text-[9px] leading-4 text-muted">A customer-uploaded screenshot is not treated as proof of payment. Confirmation requires provider verification or authorised reconciliation.</p>
      <ReceiptModal id={receiptId} onClose={() => setReceiptId(null)} />
    </div>
  )
}

export function ReceiptModal({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['receipt', id],
    queryFn: async () => (await api.get(`/customer/payments/${id}/receipt`)).data.data as ReceiptData,
    enabled: !!id,
  })

  return (
    <Modal open={!!id} onClose={onClose} title="Payment receipt" width="max-w-xl" footer={<><button onClick={() => window.print()} className="btn-outline"><Printer className="h-3.5 w-3.5" /> Print</button><button onClick={onClose} className="btn-dark">Close</button></>}>
      {isLoading || !data ? <div className="space-y-3"><div className="skeleton h-10" /><div className="skeleton h-32" /></div> : (
        <div className="print-card" id="receipt">
          <div className="flex items-start justify-between border-b pb-5">
            <div><p className="text-[15px] font-extrabold tracking-[-0.03em]">{data.issuer.name}</p><p className="mt-0.5 text-[9px] text-muted">Official payment receipt</p></div>
            <Badge tone="green" dot>{titleCase(data.status)}</Badge>
          </div>
          <div className="mt-6 flex items-end justify-between"><div><p className="text-[9px] uppercase tracking-[0.12em] text-muted">Amount paid</p><p className="display mt-1 text-[2.4rem] leading-none">{money(data.amount)}</p></div><div className="text-right text-[9px] text-muted"><p>{data.receipt_number}</p><p className="mt-1">{dateTime(data.paid_at)}</p></div></div>
          <div className="mt-6 grid grid-cols-2 gap-4 border-y py-4 text-[10.5px]">
            {[['Customer', data.customer_name], ['Customer reference', data.customer_reference], ['Loan', data.loan_reference], ['Method', titleCase(data.method)], ['Payment reference', data.payment_reference]].map(([label, value]) => <div key={label}><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 font-semibold">{value}</p></div>)}
          </div>
          <div className="mt-4"><p className="text-[8px] uppercase tracking-[0.12em] text-muted">Allocation</p><div className="mt-2 space-y-1.5 text-[10px]">{Object.entries(data.allocations).map(([component, amount]) => <div key={component} className="flex justify-between"><span className="capitalize text-muted">{component.replaceAll('_', ' ')}</span><span className="font-semibold">{money(amount)}</span></div>)}</div></div>
          <p className="mt-5 text-[8.5px] leading-4 text-muted">{data.issuer.note}</p>
        </div>
      )}
    </Modal>
  )
}
