import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, CheckCircle2, ChevronDown, Plus, Target, Users, X } from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { AjoGroup } from '../../types'
import { Badge, Field, PageLoader, Spinner } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

const blankMember = () => ({ name: '', phone: '' })

export function AjoPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const groups = useQuery({ queryKey: ['ajo-groups'], queryFn: async () => (await api.get('/customer/ajo-groups')).data.data as AjoGroup[] })

  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('10000')
  const [frequency, setFrequency] = useState<'weekly' | 'monthly'>('monthly')
  const [memberLimit, setMemberLimit] = useState(5)
  const [startDate, setStartDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
  const [members, setMembers] = useState([blankMember()])

  const reset = () => {
    setName(''); setAmount('10000'); setFrequency('monthly'); setMemberLimit(5)
    setStartDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)); setMembers([blankMember()]); setError('')
  }

  const create = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await api.post('/customer/ajo-groups', { name, contribution_amount: amount, frequency, member_limit: memberLimit, start_date: startDate, members })
      toast('Ajo group submitted for admin approval.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['ajo-groups'] })
      setOpen(false); reset()
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  if (groups.isLoading || !groups.data) return <PageLoader label="Loading Ajo groups" />

  return (
    <div className="space-y-4 pb-2">
      <header className="flex items-start justify-between gap-3">
        <div>
          <Badge tone="gold" dot>Ajo group savings</Badge>
          <h1 className="mt-2 text-[26px] font-extrabold leading-none tracking-[-0.035em]">Save together.</h1>
          <p className="mt-1.5 text-[11px] leading-5 text-muted">Form a group of 5–30, set the contribution and choose the payout order. Admin approval activates it.</p>
        </div>
        <button onClick={() => setOpen(true)} className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald text-white shadow-lg" aria-label="Create Ajo group"><Plus className="h-5 w-5" /></button>
      </header>

      {!groups.data.length ? (
        <div className="app-card p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gold-soft text-[#9a6f00]"><Target className="h-5 w-5" /></span>
          <p className="mt-3 text-[13px] font-bold">No Ajo groups yet</p>
          <p className="mx-auto mt-1 max-w-[280px] text-[10px] leading-4 text-muted">Create a group, add your members and choose who gets paid in each cycle. It goes to admin for approval.</p>
          <button onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald px-5 py-2.5 text-[11.5px] font-bold text-white"><Plus className="h-4 w-4" /> Create a group</button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {groups.data.map((group) => {
            const isOpen = expanded === group.id
            return (
              <div key={group.id} className="app-card overflow-hidden">
                <button onClick={() => setExpanded(isOpen ? null : group.id)} className="flex w-full items-start gap-3 p-4 text-left">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-soft text-[#9a6f00]"><Users className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2"><span className="truncate text-[12.5px] font-bold">{group.name}</span><Badge tone={group.status === 'active' ? 'green' : group.status === 'rejected' ? 'red' : 'gold'}>{titleCase(group.status)}</Badge></span>
                    <span className="mt-0.5 block truncate text-[9.5px] text-muted">{group.reference} · {group.members.length}/{group.member_limit} members · {money(group.contribution_amount)} / {group.frequency}</span>
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {isOpen && (
                  <div className="border-t border-line/70 px-4 py-3">
                    <div className="grid grid-cols-2 gap-2 text-[10px]">
                      <div className="rounded-lg bg-cream/60 p-2.5"><p className="text-[8px] uppercase tracking-[0.08em] text-muted">Start date</p><p className="mt-0.5 font-bold">{date(group.start_date)}</p></div>
                      <div className="rounded-lg bg-cream/60 p-2.5"><p className="text-[8px] uppercase tracking-[0.08em] text-muted">Group pot / cycle</p><p className="mt-0.5 font-bold">{money(Number(group.contribution_amount) * group.members.length)}</p></div>
                    </div>

                    <p className="mt-3 text-[9px] font-bold uppercase tracking-[0.1em] text-muted">Members & payout order</p>
                    <ol className="mt-1.5 space-y-1.5">
                      {group.members.map((member, index) => (
                        <li key={member.id} className="flex items-center gap-2 text-[10px]">
                          <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-soft text-[8px] font-bold text-emerald">{index + 1}</span>
                          <span className="min-w-0 flex-1 truncate font-semibold">{member.name}{member.is_creator ? ' (you)' : ''}</span>
                          <span className="text-[9px] text-muted">{member.phone}</span>
                        </li>
                      ))}
                    </ol>

                    {group.status === 'pending_approval' && <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-gold-soft/70 px-3 py-2 text-[9px] text-[#715200]"><CalendarDays className="h-3 w-3" /> Waiting for admin approval. The payout schedule appears once approved.</p>}
                    {group.status === 'rejected' && group.rejection_reason && <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-[9px] text-danger">Rejected: {group.rejection_reason}</p>}
                    {group.status === 'active' && (
                      <div className="mt-3">
                        <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-muted">Payout schedule</p>
                        <div className="mt-1.5 space-y-1.5">
                          {group.schedule.map((cycle) => (
                            <div key={cycle.cycle} className="flex items-center justify-between gap-2 rounded-lg border border-line/70 px-2.5 py-2 text-[9.5px]">
                              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-emerald" /> Cycle {cycle.cycle} · {date(cycle.date)}</span>
                              <span className="text-right"><span className="block font-bold">{cycle.recipient_name}</span><span className="block text-[8px] text-muted">{money(cycle.amount)}</span></span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <p className="text-center text-[9px] leading-4 text-muted">Ajo group planner. Contributions and payouts will be enabled after admin approval and partner review. No real money moves in this view.</p>

      {open && createPortal(
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-ink/55 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
          <div className="flex max-h-[94dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[28px] bg-cream sm:rounded-[28px]">
            <div className="flex items-center justify-between border-b border-line/80 bg-paper px-4 py-3.5"><div><p className="text-[13px] font-bold">Create Ajo group</p><p className="text-[9px] text-muted">You are member 1 by default</p></div><button onClick={() => setOpen(false)} className="app-icon-btn" aria-label="Close"><X className="h-4 w-4" /></button></div>
            <form onSubmit={create} className="overflow-y-auto p-4">
              <Field label="Group name"><input value={name} onChange={(e) => setName(e.target.value)} required className="input" placeholder="e.g. Lagos Market Ajo" /></Field>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Field label="Contribution"><div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-muted">₦</span><input type="number" min={1000} max={1000000} value={amount} onChange={(e) => setAmount(e.target.value)} required className="input !pl-7" /></div></Field>
                <Field label="Frequency"><select value={frequency} onChange={(e) => setFrequency(e.target.value as 'weekly' | 'monthly')} className="input"><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></Field>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Field label="Group size"><select value={memberLimit} onChange={(e) => setMemberLimit(Number(e.target.value))} className="input">{[5, 10, 20, 30].map((size) => <option key={size} value={size}>{size} members</option>)}</select></Field>
                <Field label="Start date"><input type="date" value={startDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setStartDate(e.target.value)} required className="input" /></Field>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between"><p className="label !mb-0">Members (excluding you)</p><button type="button" onClick={() => setMembers((current) => current.length < memberLimit - 1 ? [...current, blankMember()] : current)} disabled={members.length >= memberLimit - 1} className="inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald disabled:opacity-40"><Plus className="h-3 w-3" /> Add member</button></div>
                <div className="space-y-2">
                  {members.map((member, index) => (
                    <div key={index} className="flex gap-2">
                      <input value={member.name} onChange={(e) => setMembers((current) => current.map((m, i) => i === index ? { ...m, name: e.target.value } : m))} required className="input" placeholder="Member name" />
                      <input value={member.phone} onChange={(e) => setMembers((current) => current.map((m, i) => i === index ? { ...m, phone: e.target.value } : m))} required inputMode="numeric" className="input" placeholder="0803 000 0000" />
                      {members.length > 1 && <button type="button" onClick={() => setMembers((current) => current.filter((_, i) => i !== index))} className="grid h-[46px] w-10 shrink-0 place-items-center rounded-xl border border-line text-muted"><X className="h-3.5 w-3.5" /></button>}
                    </div>
                  ))}
                </div>
                <p className="mt-1.5 text-[8.5px] text-muted">Payout order follows this list: you first, then the members as added.</p>
              </div>

              {error && <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
              <button disabled={busy || members.some((m) => !m.name || !m.phone)} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald text-[12px] font-bold text-white disabled:opacity-50">{busy ? <><Spinner /> Submitting…</> : 'Submit for approval'}</button>
              <p className="mt-2 text-center text-[8.5px] text-muted">Admin approval creates the cycle schedule.</p>
            </form>
          </div>
        </div>, document.body)}
    </div>
  )
}
