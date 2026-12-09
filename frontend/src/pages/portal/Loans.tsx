import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Download, Printer, Wallet } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { Loan, Paginated, SettlementQuote } from '../../types'
import { Badge, Callout, EmptyState, LinkButton, Modal, PageHeader, PageLoader, Progress, Spinner, StatusBadge, TableSkeleton } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

export function LoansPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['customer-loans'],
    queryFn: async () => (await api.get('/customer/loans?per_page=20')).data as Paginated<Loan>,
  })

  return (
    <div>
      <PageHeader title="My loans" copy="Every loan keeps its original pricing snapshot, schedule and transaction history." badge={<Badge tone="neutral">{data?.total ?? 0} loans</Badge>} action={<LinkButton to="/portal/applications/new" variant="dark" size="sm">Apply again</LinkButton>} />
      {isLoading ? <TableSkeleton /> : !data?.data.length ? <EmptyState icon={<Wallet className="h-5 w-5" />} title="No loans yet" copy="An approved and accepted application becomes a loan here." action={<LinkButton to="/portal/applications/new" size="sm">Start an application</LinkButton>} /> : (
        <div className="grid gap-3">
          {data.data.map((loan) => {
            const paid = (Number(loan.total_paid) / Number(loan.total_repayment)) * 100
            return (
              <Link key={loan.id} to={`/portal/loans/${loan.id}`} className="surface p-5 transition hover:border-emerald/30 hover:shadow-md">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div><div className="flex flex-wrap items-center gap-2"><p className="text-[13px] font-bold">{loan.reference}</p><StatusBadge status={loan.status} />{loan.is_test && <Badge tone="gold">Simulation</Badge>}</div><p className="mt-1 text-[10.5px] text-muted">Principal {money(loan.principal)} · Monthly {money(loan.monthly_instalment)} · {loan.is_test ? 'Demo record' : 'Live record'}</p></div>
                  <div className="text-left sm:text-right"><p className="text-[9px] uppercase tracking-[0.12em] text-muted">Outstanding</p><p className="text-[18px] font-bold">{money(loan.outstanding_balance)}</p></div>
                </div>
                <div className="mt-4"><Progress value={paid} /></div>
                <div className="mt-2 flex items-center justify-between text-[9px] text-muted"><span>{paid.toFixed(0)}% repaid</span><span className="font-semibold text-emerald">Open loan <ArrowRight className="inline h-3 w-3" /></span></div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function LoanDetailPage() {
  const { id } = useParams()
  const [settlement, setSettlement] = useState<SettlementQuote | null>(null)
  const [settlementOpen, setSettlementOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()
  const { data, isLoading } = useQuery({
    queryKey: ['customer-loan', id],
    queryFn: async () => (await api.get(`/customer/loans/${id}`)).data.data as Loan,
  })

  if (isLoading || !data) return <PageLoader label="Loading loan" />
  const paidPercent = (Number(data.total_paid) / Number(data.total_repayment)) * 100

  const getSettlement = async () => {
    setBusy(true)
    try {
      const response = await api.get(`/customer/loans/${data.id}/settlement`)
      setSettlement(response.data.data as SettlementQuote)
      setSettlementOpen(true)
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/portal/loans" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> All loans</Link>
      <PageHeader title={data.reference} copy={`${titleCase(data.status)} · disbursed ${date(data.disbursed_at)}`} badge={<><StatusBadge status={data.status} />{data.is_test && <Badge tone="gold">Simulation record</Badge>}</>} action={<LinkButton to="/portal/repayments" variant="outline" size="sm">Payment history</LinkButton>} />

      {data.is_test && <Callout tone="warning" title="Simulation loan">This loan record is part of the controlled demonstration dataset. It does not represent real money disbursed to you.</Callout>}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_.68fr]">
        <div className="space-y-4">
          <div className="surface p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Outstanding balance</p><p className="display mt-1 text-[clamp(1.9rem,9vw,2.8rem)] leading-none">{money(data.outstanding_balance)}</p><p className="mt-1 text-[10px] text-muted">of {money(data.total_repayment)} contractual repayment</p></div><div className="sm:text-right"><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Monthly instalment</p><p className="mt-1 text-[20px] font-bold">{money(data.monthly_instalment)}</p></div></div>
            <div className="mt-6"><Progress value={paidPercent} label /></div>
            <div className="mt-6 grid gap-3 grid-cols-2 sm:grid-cols-4">{[['Principal', money(data.principal)], ['Total paid', money(data.total_paid)], ['First due', date(data.first_due_date)], ['Maturity', date(data.maturity_date)]].map(([label, value]) => <div key={label} className="rounded-lg bg-cream p-3"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[11px] font-bold">{value}</p></div>)}</div>
          </div>

          <div className="surface overflow-hidden">
            <div className="flex flex-col gap-2 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Repayment schedule</p><div className="flex items-center gap-2"><button onClick={() => window.print()} className="btn-outline !px-3 !py-1.5 !text-[10px]"><Printer className="h-3 w-3" /> Print</button></div></div>
            <div className="divide-y divide-line/70">
              {data.schedules?.map((row) => (
                <div key={row.id ?? row.installment_no} className="px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold">#{row.installment_no} · {date(row.due_date)}</p>
                    <StatusBadge status={row.status} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[9.5px]">
                    <div className="flex justify-between"><span className="text-muted">Principal</span><span className="font-semibold">{money(row.principal_due)}</span></div>
                    <div className="flex justify-between"><span className="text-muted">Interest</span><span className="font-semibold">{money(row.interest_due)}</span></div>
                    <div className="flex justify-between"><span className="text-muted">Charges</span><span className="font-semibold">{money(Number(row.insurance_due) + Number(row.annual_charge_due))}</span></div>
                    <div className="flex justify-between"><span className="text-muted">Paid</span><span className="font-semibold text-emerald">{money(row.amount_paid)}</span></div>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-line/60 pt-2"><span className="text-[9px] uppercase tracking-[0.08em] text-muted">Total due</span><span className="text-[12px] font-extrabold">{money(row.total_due)}</span></div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Loan terms</p>
            <div className="mt-4 space-y-2.5 text-[10.5px]">{[['Interest', money(data.interest_amount)], ['Insurance', money(data.insurance_amount)], ['Annual charge', money(data.annual_charge_amount)], ['Security deposit', money(data.security_deposit_amount)]].map(([label, value]) => <div key={label} className="flex justify-between"><span className="text-muted">{label}</span><span className="font-semibold">{value}</span></div>)}</div>
            <div className="mt-4 border-t pt-3"><div className="flex justify-between"><span className="text-[10.5px] font-bold">Contractual total</span><span className="font-bold">{money(data.total_repayment)}</span></div></div>
            <p className="mt-3 text-[9px] leading-4 text-muted">Pricing was captured when this loan was created and will not change if products are updated later.</p>
          </div>

          {data.securityDeposit && (
            <div className="rounded-[1.1rem] border border-gold/25 bg-gold-soft/50 p-5">
              <div className="flex items-center justify-between"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Security deposit</p><Badge tone="gold">{titleCase(data.securityDeposit.status)}</Badge></div>
              <p className="mt-3 text-[20px] font-bold">{money(data.securityDeposit.amount_collected)}</p>
              <p className="mt-1 text-[9.5px] leading-4 text-muted">Refundable and held separately. It is not interest or revenue. Refunds require an authorised staff action.</p>
            </div>
          )}

          {['active', 'partially_repaid', 'overdue'].includes(data.status) && <button onClick={() => void getSettlement()} disabled={busy} className="btn-outline w-full">{busy ? <Spinner /> : 'Get early settlement quote'}</button>}

          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">How to repay</p>
            <p className="mt-2 text-[10.5px] leading-5 text-muted">Online payment collection is not activated in Phase 1. Contact support to confirm the authorised repayment channel. Staff-recorded payments receive a receipt and a ledger entry.</p>
            <div className="mt-3 flex flex-col gap-2"><Link to="/portal/support" className="btn-outline !py-2.5 !text-[10.5px]">Contact collections</Link><Link to="/portal/repayments" className="btn-ghost !py-2.5 !text-[10.5px]">View receipts</Link></div>
          </div>
        </div>
      </div>

      <Modal open={settlementOpen} onClose={() => setSettlementOpen(false)} title="Early settlement quote">
        {settlement ? <div className="space-y-4"><p className="text-[11px] leading-5 text-muted">This quote is indicative and must be confirmed by an authorised staff member before payment.</p><div className="space-y-2.5 rounded-xl bg-cream p-4 text-[11px]">{[['Outstanding principal', settlement.principal_outstanding], ['Interest adjustment', settlement.interest_adjustment], ['Insurance adjustment', settlement.insurance_adjustment], ['Annual charge adjustment', settlement.annual_charge_adjustment]].map(([label, value]) => <div key={label} className="flex justify-between"><span className="text-muted">{label}</span><span className="font-semibold">{money(value)}</span></div>)}<div className="flex justify-between border-t pt-3 text-[13px] font-bold"><span>Settlement amount</span><span>{money(settlement.settlement_amount)}</span></div></div><div className="flex gap-2"><Link to="/portal/support" className="btn-primary flex-1">Arrange settlement</Link><a href={`/api/customer/loans/${data.id}/settlement`} className="btn-outline" onClick={(e) => e.preventDefault()}><Download className="h-3.5 w-3.5" /> Save</a></div></div> : <Spinner />}
      </Modal>
    </div>
  )
}
