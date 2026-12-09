import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check, ChevronRight, Copy, CreditCard, Eye, EyeOff, LockKeyhole, Nfc, Plus, ShieldCheck,
  SlidersHorizontal, Snowflake, Sparkles, Trash2, X,
} from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { money } from '../../lib/format'
import type { VirtualCard, VirtualCardDetails } from '../../types'
import { Badge, Field, PageLoader, Spinner } from '../../components/UI'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

const designs = {
  emerald: { label: 'Emerald', value: 'linear-gradient(135deg, #0d7f4a 0%, #06603a 52%, #043a23 100%)' },
  gold: { label: 'Gold', value: 'linear-gradient(135deg, #d9a520 0%, #b57f00 55%, #7a5400 100%)' },
  ink: { label: 'Ink', value: 'linear-gradient(135deg, #2a4033 0%, #17251d 55%, #0a140f 100%)' },
} as const

type Design = keyof typeof designs

function BrandMark({ brand, light = true }: { brand: string; light?: boolean }) {
  if (brand === 'mastercard') {
    return (
      <span className="flex items-center gap-1">
        <span className="relative flex">
          <span className="h-3.5 w-3.5 rounded-full bg-[#eb001b]/90" />
          <span className="-ml-1.5 h-3.5 w-3.5 rounded-full bg-[#f79e1b]/90" />
        </span>
        <span className={light ? 'text-[7.5px] font-bold lowercase tracking-[0.02em] text-white/85' : 'text-[7.5px] font-bold lowercase text-ink/70'}>mastercard</span>
      </span>
    )
  }
  return <span className={`text-[11px] font-extrabold italic tracking-[-0.04em] ${light ? 'text-white' : 'text-ink'}`}>VISA</span>
}

function CardArt({ name, last4, expiry, brand, design, status, compact = false }: {
  name: string
  last4: string
  expiry: string
  brand: string
  design: Design
  status?: string
  compact?: boolean
}) {
  return (
    <div className={`card-art relative w-full overflow-hidden rounded-[20px] text-white shadow-[0_18px_44px_rgba(4,40,24,0.28)] ${compact ? 'p-3.5' : 'p-4 sm:p-5'}`} style={{ background: designs[design].value, aspectRatio: '1.586 / 1' }}>
      <span className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full border border-white/15" />
      <span className="pointer-events-none absolute -right-4 -top-6 h-24 w-24 rounded-full border border-gold/25" />
      <span className="pointer-events-none absolute -bottom-16 -left-8 h-40 w-40 rounded-full bg-white/5 blur-2xl" />

      <div className="relative flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white p-1"><img src="/brand/budget-save-mark.png" alt="" className="h-full w-full object-contain" /></span>
          <div>
            <p className="text-[8.5px] font-extrabold tracking-[0.12em]">BUDGET S-BANK</p>
            <p className="text-[6.5px] font-bold uppercase tracking-[0.16em] text-white/50">Virtual card</p>
          </div>
        </div>
        {status && <span className={`rounded-full border px-2 py-0.5 text-[6.5px] font-bold uppercase tracking-[0.1em] ${status === 'frozen' ? 'border-white/30 bg-white/15 text-white' : 'border-[#8ef0bd]/40 bg-[#8ef0bd]/15 text-[#8ef0bd]'}`}>{status}</span>}
      </div>

      <div className="relative mt-3 flex items-center gap-2">
        <span className="relative h-6 w-8 overflow-hidden rounded-[5px] bg-[linear-gradient(135deg,#f5d98b,#c99b2b)]">
          <span className="absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-[#8a6500]/40" />
          <span className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-[#8a6500]/40" />
        </span>
        <Nfc className="h-4 w-4 text-white/60" />
      </div>

      <p className={`relative mt-2 font-mono tracking-[0.1em] text-white/95 ${compact ? 'text-[13px]' : 'text-[15px] sm:text-[17px]'}`}>•••• •••• •••• {last4 || '••••'}</p>

      <div className="relative mt-2 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[6px] font-bold uppercase tracking-[0.14em] text-white/40">Card holder</p>
          <p className="truncate text-[9.5px] font-bold uppercase tracking-[0.06em]">{name || 'YOUR NAME'}</p>
        </div>
        <div className="text-right">
          <p className="text-[6px] font-bold uppercase tracking-[0.14em] text-white/40">Expires</p>
          <p className="text-[9.5px] font-bold">{expiry || '••/••'}</p>
        </div>
        <BrandMark brand={brand} />
      </div>
    </div>
  )
}

export function CardsPage() {
  const { user } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const cards = useQuery({
    queryKey: ['virtual-cards'],
    queryFn: async () => (await api.get('/customer/cards')).data.data as VirtualCard[],
  })

  const activeCards = useMemo(() => (cards.data ?? []).filter((card) => card.status !== 'terminated'), [cards.data])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = activeCards.find((card) => card.id === selectedId) ?? activeCards[0]

  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState(user?.name?.toUpperCase() ?? '')
  const [design, setDesign] = useState<Design>('emerald')
  const [brand, setBrand] = useState<'visa' | 'mastercard'>('visa')
  const [limit, setLimit] = useState('200000')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const [editLimit, setEditLimit] = useState(false)
  const [limitValue, setLimitValue] = useState('')
  const [revealOpen, setRevealOpen] = useState(false)
  const [terminateOpen, setTerminateOpen] = useState(false)

  useEffect(() => { if (selected) setLimitValue(selected.spend_limit) }, [selected?.id])

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['virtual-cards'] })

  const create = async () => {
    setBusy(true); setError('')
    try {
      const response = await api.post('/customer/cards', { name_on_card: name, design, brand, spend_limit: limit })
      toast('Virtual card created.', 'success')
      await refresh()
      setSelectedId(response.data.data.id)
      setCreateOpen(false)
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const toggleFreeze = async () => {
    if (!selected) return
    setBusy(true)
    try {
      await api.patch(`/customer/cards/${selected.id}`, { status: selected.status === 'frozen' ? 'active' : 'frozen' })
      toast(selected.status === 'frozen' ? 'Card unfrozen.' : 'Card frozen.', 'success')
      await refresh()
    } catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(false) }
  }

  const saveLimit = async () => {
    if (!selected) return
    setBusy(true)
    try {
      await api.patch(`/customer/cards/${selected.id}`, { spend_limit: limitValue })
      toast('Card limit updated.', 'success')
      setEditLimit(false)
      await refresh()
    } catch (err) { toast(apiErrorMessage(err), 'error') } finally { setBusy(false) }
  }

  if (cards.isLoading) return <PageLoader label="Loading your cards" />

  return (
    <div className="space-y-4 pb-2">
      <header className="flex items-start justify-between gap-3">
        <div>
          <Badge tone="gold" dot>Sandbox virtual cards</Badge>
          <h1 className="mt-2 text-[26px] font-extrabold leading-none tracking-[-0.035em]">Your cards.</h1>
          <p className="mt-1.5 text-[11px] leading-5 text-muted">Branded cards for online spending, with limits and instant freeze.</p>
        </div>
        <button onClick={() => { setError(''); setCreateOpen(true) }} disabled={activeCards.length >= 3} className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald text-white shadow-lg disabled:opacity-40" aria-label="Create virtual card"><Plus className="h-5 w-5" /></button>
      </header>

      {activeCards.length === 0 ? (
        <div className="app-card p-4">
          <CardArt name={user?.name?.toUpperCase() ?? ''} last4="" expiry="" brand="visa" design="emerald" compact />
          <div className="mt-4 text-center">
            <p className="text-[13px] font-bold">Create your first virtual card</p>
            <p className="mx-auto mt-1 max-w-[280px] text-[10px] leading-4 text-muted">Choose a design, set a spending limit and use it for online checkout in the sandbox.</p>
            <button onClick={() => setCreateOpen(true)} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald px-5 py-2.5 text-[11.5px] font-bold text-white"><CreditCard className="h-4 w-4" /> Create a card</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex snap-x gap-3 overflow-x-auto pb-1 scrollbar-thin">
            {activeCards.map((card) => (
              <button key={card.id} onClick={() => setSelectedId(card.id)} className={`w-[270px] shrink-0 snap-start rounded-[22px] transition sm:w-[300px] ${selected?.id === card.id ? 'ring-2 ring-emerald ring-inset' : 'opacity-90'}`}>
                <CardArt name={card.name_on_card} last4={card.last4} expiry={card.expiry} brand={card.brand} design={card.design} status={card.status} compact />
              </button>
            ))}
            {activeCards.length < 3 && (
              <button onClick={() => setCreateOpen(true)} className="flex w-[130px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[22px] border border-dashed border-emerald/30 bg-emerald-soft/40 text-emerald">
                <Plus className="h-5 w-5" />
                <span className="text-[9.5px] font-bold">Add card</span>
              </button>
            )}
          </div>

          {selected && (
            <section className="app-card p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[12px] font-bold">Card •••• {selected.last4}</p>
                  <p className="text-[9px] text-muted">{selected.reference} · {selected.brand_label}</p>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.08em] ${selected.status === 'frozen' ? 'border-[#b9d4ea] bg-[#edf5fb] text-[#225b86]' : 'border-emerald/20 bg-emerald-soft text-emerald'}`}>{selected.status}</span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => { setError(''); setRevealOpen(true) }} className="flex items-center gap-2 rounded-xl border border-line bg-cream/60 px-3 py-2.5 text-[10px] font-bold"><Eye className="h-3.5 w-3.5 shrink-0 text-emerald" /> Details</button>
                <button onClick={() => void toggleFreeze()} disabled={busy} className="flex items-center gap-2 rounded-xl border border-line bg-cream/60 px-3 py-2.5 text-[10px] font-bold"><Snowflake className="h-3.5 w-3.5 shrink-0 text-[#225b86]" /> {selected.status === 'frozen' ? 'Unfreeze' : 'Freeze'}</button>
                <button onClick={() => setEditLimit((value) => !value)} className="flex items-center gap-2 rounded-xl border border-line bg-cream/60 px-3 py-2.5 text-[10px] font-bold"><SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#9a6f00]" /> Limit</button>
                <button onClick={() => setTerminateOpen(true)} className="flex items-center gap-2 rounded-xl border border-danger/15 bg-danger/5 px-3 py-2.5 text-[10px] font-bold text-danger"><Trash2 className="h-3.5 w-3.5 shrink-0" /> Terminate</button>
              </div>

              {editLimit && (
                <div className="mt-3 flex items-end gap-2 rounded-xl border border-line bg-cream/50 p-3">
                  <Field label="Monthly spend limit" className="flex-1">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-muted">₦</span>
                      <input type="number" value={limitValue} onChange={(event) => setLimitValue(event.target.value)} className="input !pl-7" min={1000} max={1000000} />
                    </div>
                  </Field>
                  <button onClick={() => void saveLimit()} disabled={busy} className="h-[46px] rounded-xl bg-emerald px-4 text-[10.5px] font-bold text-white disabled:opacity-50">Save</button>
                </div>
              )}

              <div className="mt-3 flex items-center justify-between rounded-xl bg-cream/60 px-3 py-2.5 text-[9.5px]">
                <span className="text-muted">Card limit</span>
                <span className="font-bold">{money(selected.spend_limit)}</span>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[8.5px] leading-4 text-muted"><ShieldCheck className="h-3 w-3 text-emerald" /> Sandbox card only. It cannot be used for real purchases.</p>
            </section>
          )}
        </>
      )}

      <div className="app-card p-4">
        <div className="flex items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-soft text-[#9a6f00]"><Sparkles className="h-4 w-4" /></span>
          <div>
            <p className="text-[11.5px] font-bold">How virtual cards work here</p>
            <p className="mt-1 text-[9.5px] leading-4 text-muted">Cards are branded for the app and generated in the sandbox. Limit, freeze and terminate controls are instant. Live issuing needs a licensed card partner.</p>
          </div>
        </div>
      </div>

      {createOpen && createPortal(
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-ink/55 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false) }}>
          <div className="flex max-h-[94dvh] w-full max-w-[500px] flex-col overflow-hidden rounded-t-[28px] bg-cream sm:rounded-[28px]">
            <div className="flex items-center justify-between border-b border-line/80 bg-paper px-4 py-3.5">
              <div><p className="text-[13px] font-bold">Create virtual card</p><p className="text-[9px] text-muted">Branded sandbox card</p></div>
              <button onClick={() => setCreateOpen(false)} className="app-icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <div className="overflow-y-auto p-4">
              <div className="mx-auto max-w-[320px]"><CardArt name={name} last4="••••" expiry="••/••" brand={brand} design={design} compact /></div>

              <div className="mt-4">
                <Field label="Name on card"><input value={name} onChange={(event) => setName(event.target.value.toUpperCase().slice(0, 26))} className="input uppercase" placeholder="YOUR NAME" /></Field>
              </div>

              <div className="mt-3">
                <p className="label">Card design</p>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(designs) as Design[]).map((key) => (
                    <button key={key} onClick={() => setDesign(key)} className={`rounded-xl border p-1.5 transition ${design === key ? 'border-emerald ring-2 ring-emerald/20' : 'border-line'}`}>
                      <span className="block h-8 rounded-md" style={{ background: designs[key].value }} />
                      <span className="mt-1 block text-[8.5px] font-bold">{designs[key].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {(['visa', 'mastercard'] as const).map((item) => (
                  <button key={item} onClick={() => setBrand(item)} className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-[10px] font-bold capitalize transition ${brand === item ? 'border-emerald bg-emerald-soft/60 text-emerald-deep' : 'border-line bg-paper text-muted'}`}>{item === 'visa' ? <span className="text-[12px] font-extrabold italic">VISA</span> : <><span className="flex"><span className="h-3 w-3 rounded-full bg-[#eb001b]" /><span className="-ml-1.5 h-3 w-3 rounded-full bg-[#f79e1b]" /></span> Mastercard</>}</button>
                ))}
              </div>

              <div className="mt-3">
                <Field label="Monthly spend limit" hint="₦1,000 – ₦1,000,000">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-muted">₦</span>
                    <input type="number" value={limit} onChange={(event) => setLimit(event.target.value)} className="input !pl-7" min={1000} max={1000000} />
                  </div>
                </Field>
              </div>

              {error && <p className="mt-3 rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}

              <button onClick={() => void create()} disabled={busy} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald text-[12px] font-bold text-white disabled:opacity-50">{busy ? <><Spinner /> Creating…</> : <>Create card <ChevronRight className="h-4 w-4" /></>}</button>
              <p className="mt-2 text-center text-[8.5px] leading-4 text-muted">No real card is issued. Details are sandbox data for testing.</p>
            </div>
          </div>
        </div>, document.body)}

      {revealOpen && selected && createPortal(
        <RevealCard card={selected} onClose={() => setRevealOpen(false)} />, document.body)}

      {terminateOpen && selected && createPortal(
        <TerminateCard card={selected} onClose={() => setTerminateOpen(false)} onDone={() => { setTerminateOpen(false); void refresh() }} />, document.body)}
    </div>
  )
}

function RevealCard({ card, onClose }: { card: VirtualCard; onClose: () => void }) {
  const { toast } = useToast()
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [details, setDetails] = useState<VirtualCardDetails | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (!details) return
    const timer = window.setTimeout(() => setDetails(null), 30_000)
    return () => window.clearTimeout(timer)
  }, [details])

  const reveal = async () => {
    setBusy(true); setError('')
    try {
      const response = await api.post(`/customer/cards/${card.id}/details`, { transaction_pin: pin })
      setDetails(response.data.data as VirtualCardDetails)
      setPin('')
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const copy = async (value: string, label: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(label); window.setTimeout(() => setCopied(''), 1600) } catch { toast('Could not copy.', 'error') }
  }

  return (
    <div className="fixed inset-0 z-[210] flex items-end justify-center bg-ink/55 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="w-full max-w-[440px] rounded-t-[28px] bg-cream p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[28px]">
        <div className="mb-3 flex items-center justify-between">
          <div><p className="text-[13px] font-bold">Card details</p><p className="text-[9px] text-muted">Hidden again after 30 seconds</p></div>
          <button onClick={onClose} className="app-icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        {!details ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-gold/25 bg-gold-soft/50 px-3 py-2.5 text-[9.5px] leading-4 text-[#715200]"><LockKeyhole className="mr-1 inline h-3 w-3" /> Enter your transaction PIN to reveal the card number and CVV.</div>
            <Field label="Transaction PIN"><input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} className="input tracking-[0.45em]" placeholder="••••" /></Field>
            {error && <p className="text-[10px] text-danger">{error}</p>}
            <button onClick={() => void reveal()} disabled={busy || pin.length !== 4} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald text-[12px] font-bold text-white disabled:opacity-50">{busy ? <><Spinner /> Checking…</> : <><Eye className="h-4 w-4" /> Reveal details</>}</button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="mx-auto max-w-[320px]"><CardArt name={details.name_on_card} last4={details.number.slice(-4)} expiry={details.expiry} brand={details.brand} design={card.design} compact /></div>
            <div className="app-card divide-y divide-line/60 overflow-hidden">
              {[
                { label: 'Card number', value: details.number, key: 'pan' },
                { label: 'Expiry', value: details.expiry, key: 'expiry' },
                { label: 'CVV', value: details.cvv, key: 'cvv' },
              ].map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-3 px-3.5 py-3">
                  <div><p className="text-[8.5px] uppercase tracking-[0.1em] text-muted">{row.label}</p><p className="mt-0.5 font-mono text-[12px] font-bold tracking-[0.06em]">{row.value}</p></div>
                  <button onClick={() => void copy(row.value, row.key)} className="app-icon-btn !h-8 !w-8" aria-label={`Copy ${row.label}`}>{copied === row.key ? <Check className="h-3.5 w-3.5 text-emerald" /> : <Copy className="h-3.5 w-3.5" />}</button>
                </div>
              ))}
            </div>
            <button onClick={() => setDetails(null)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-paper py-2.5 text-[10.5px] font-bold"><EyeOff className="h-3.5 w-3.5" /> Hide details</button>
          </div>
        )}
      </div>
    </div>
  )
}

function TerminateCard({ card, onClose, onDone }: { card: VirtualCard; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast()
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const terminate = async () => {
    setBusy(true); setError('')
    try {
      await api.delete(`/customer/cards/${card.id}`, { data: { transaction_pin: pin } })
      toast('Virtual card terminated.', 'success')
      onDone()
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[210] flex items-end justify-center bg-ink/55 backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="w-full max-w-[420px] rounded-t-[28px] bg-cream p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-[28px]">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[13px] font-bold">Terminate card •••• {card.last4}</p>
          <button onClick={onClose} className="app-icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="rounded-xl border border-danger/20 bg-danger/5 px-3 py-2.5 text-[9.5px] leading-4 text-danger">This permanently closes the sandbox card. It cannot be reactivated.</div>
        <div className="mt-3">
          <Field label="Transaction PIN"><input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} className="input tracking-[0.45em]" placeholder="••••" /></Field>
        </div>
        {error && <p className="mt-2 text-[10px] text-danger">{error}</p>}
        <button onClick={() => void terminate()} disabled={busy || pin.length !== 4} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-danger text-[12px] font-bold text-white disabled:opacity-50">{busy ? <><Spinner /> Terminating…</> : <><Trash2 className="h-4 w-4" /> Terminate card</>}</button>
      </div>
    </div>
  )
}
