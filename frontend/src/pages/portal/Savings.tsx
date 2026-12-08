import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, CalendarClock, CheckCircle2, Download, ImagePlus, Pause, Play, Plus, Target, Trash2, TrendingUp, Wallet,
} from 'lucide-react'
import { api, apiBaseUrl, apiErrorMessage, downloadFile } from '../../lib/api'
import { date, money, titleCase } from '../../lib/format'
import type { PropertyDetails, SavingsGoal } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageHeader, PageLoader, Progress, Spinner, StatusBadge } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

const categories = [
  ['property', 'Property acquisition'], ['land', 'Land purchase'], ['house', 'House purchase'], ['rent', 'Rent planning'],
  ['building', 'Building project'], ['business', 'Business expansion'], ['education', 'Education'],
  ['emergency', 'Emergency fund'], ['personal', 'Personal savings'], ['custom', 'Custom goal'],
]

const isProperty = (category: string) => ['property', 'land', 'house', 'rent', 'building'].includes(category)

export function SavingsPage() {
  const [createOpen, setCreateOpen] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['savings-goals'], queryFn: async () => (await api.get('/customer/savings-goals')).data.data as SavingsGoal[] })

  const totalTarget = data?.reduce((sum, goal) => sum + Number(goal.target_amount), 0) ?? 0
  const totalPlanned = data?.reduce((sum, goal) => sum + Number(goal.planned_total), 0) ?? 0

  return (
    <div>
      <PageHeader title="Savings & Goals" copy="A planning workspace for the things you are building. No funds are collected in this module." badge={<Badge tone="gold" dot>Planner only</Badge>} action={<button onClick={() => setCreateOpen(true)} className="btn-dark !py-2.5 !text-[11px]"><Plus className="h-3.5 w-3.5" /> New goal</button>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">Active goals</p><p className="display mt-2 text-[2rem] leading-none">{data?.filter((g) => g.status === 'active').length ?? 0}</p></div>
        <div className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">Total target</p><p className="display mt-2 text-[2rem] leading-none">{money(totalTarget)}</p></div>
        <div className="surface p-4"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">Planned to date</p><p className="display mt-2 text-[2rem] leading-none text-emerald">{money(totalPlanned)}</p></div>
      </div>

      <Callout tone="warning" title="This is not a deposit account">Planned contributions are a personal tracking tool. Budget S Bank does not accept, hold or invest money through this module, and no return is promised.</Callout>

      {isLoading ? <PageLoader label="Loading goals" /> : !data?.length ? (
        <div className="mt-4"><EmptyState icon={<Target className="h-5 w-5" />} title="No goals yet" copy="Start with a property target, rent plan, school fund or anything you are building toward." action={<button onClick={() => setCreateOpen(true)} className="btn-dark">Create your first goal</button>} /></div>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {data.map((goal) => <GoalCard key={goal.id} goal={goal} />)}
        </div>
      )}

      <CreateGoalModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  )
}

function GoalCard({ goal }: { goal: SavingsGoal }) {
  return (
    <Link to={`/portal/savings/${goal.id}`} className="surface group p-5 transition hover:border-emerald/30 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">{goal.images?.[0] ? <img src={`${apiBaseUrl}${goal.images[0].url}`} alt={goal.images[0].caption ?? goal.name} className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><Target className="h-4 w-4" /></span>}<div><p className="text-[12.5px] font-bold">{goal.name}</p><p className="mt-0.5 text-[9px] uppercase tracking-[0.1em] text-muted">{titleCase(goal.category)} · {goal.contribution_frequency}</p></div></div>
        <StatusBadge status={goal.status} />
      </div>
      <div className="mt-5 flex items-end justify-between"><div><p className="text-[9px] text-muted">Saved</p><p className="text-[15px] font-bold">{money(goal.sandbox_balance ?? goal.planned_total)}</p></div><div className="text-right"><p className="text-[9px] text-muted">Target</p><p className="text-[15px] font-bold">{money(goal.target_amount)}</p></div></div>
      <div className="mt-4"><Progress value={goal.progress_percent} /></div>
      <div className="mt-2 flex items-center justify-between text-[9px] text-muted"><span>{goal.progress_percent.toFixed(1)}% planned · {money(goal.remaining_amount)} left</span><span>{date(goal.target_date, { month: 'short', year: 'numeric' })}</span></div>
      <div className="mt-4 flex items-center justify-between border-t pt-3 text-[9.5px]"><span className="text-muted">Suggested {money(goal.suggested_contribution)} / {goal.contribution_frequency.replace('ly', '')}</span><span className="font-bold text-emerald">Open goal →</span></div>
    </Link>
  )
}

function CreateGoalModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [category, setCategory] = useState('property')
  const [form, setForm] = useState({ name: '', target_amount: '', target_date: '', contribution_frequency: 'monthly', contribution_amount: '', notes: '' })
  const [property, setProperty] = useState<PropertyDetails>({ property_type: 'land', location: '', estimated_cost: undefined, agency_fee: undefined, legal_fee: undefined, survey_fee: undefined })
  const [images, setImages] = useState<File[]>([])

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const created = (await api.post('/customer/savings-goals', {
        ...form,
        category,
        contribution_amount: form.contribution_amount || null,
        property_details: isProperty(category) ? property : null,
      })).data.data as SavingsGoal
      if (isProperty(category)) {
        for (const image of images) {
          const body = new FormData()
          body.append('image', image)
          body.append('caption', image.name)
          await api.post(`/customer/savings-goals/${created.id}/images`, body)
        }
      }
      toast('Goal created. This is a plan, not a deposit.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['savings-goals'] })
      setForm({ name: '', target_amount: '', target_date: '', contribution_frequency: 'monthly', contribution_amount: '', notes: '' })
      setImages([])
      onClose()
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create a financial goal" width="max-w-xl" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="goal-form" className="btn-dark" disabled={busy}>{busy ? <Spinner /> : 'Create goal'}</button></>}>
      <form id="goal-form" onSubmit={submit} className="space-y-4">
        <Field label="Goal name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="input" placeholder="e.g. Land at Ibeju-Lekki" /></Field>
        <Field label="Category"><select value={category} onChange={(e) => setCategory(e.target.value)} className="input">{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Target amount"><input type="number" min={1000} value={form.target_amount} onChange={(e) => setForm({ ...form, target_amount: e.target.value })} required className="input" placeholder="5000000" /></Field>
          <Field label="Target date"><input type="date" min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} required className="input" /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Contribution frequency"><select value={form.contribution_frequency} onChange={(e) => setForm({ ...form, contribution_frequency: e.target.value })} className="input"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></Field>
          <Field label="Contribution amount" hint="Leave empty to use the suggested amount"><input type="number" min={1} value={form.contribution_amount} onChange={(e) => setForm({ ...form, contribution_amount: e.target.value })} className="input" placeholder="Suggested" /></Field>
        </div>
        {isProperty(category) && (
          <div className="rounded-xl border bg-cream/50 p-4">
            <p className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em]"><TrendingUp className="h-3.5 w-3.5 text-emerald" /> Property planner</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Property type"><select value={property.property_type} onChange={(e) => setProperty({ ...property, property_type: e.target.value })} className="input"><option value="land">Land</option><option value="house">House</option><option value="apartment">Apartment</option><option value="building_project">Building project</option><option value="rent">Rent</option></select></Field>
              <Field label="Location"><input value={property.location} onChange={(e) => setProperty({ ...property, location: e.target.value })} className="input" placeholder="Ibeju-Lekki, Lagos" /></Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([['estimated_cost', 'Estimated cost'], ['agency_fee', 'Agency fee'], ['legal_fee', 'Legal fee'], ['survey_fee', 'Survey fee']] as const).map(([key, label]) => <Field key={key} label={label}><input type="number" min={0} value={property[key] ?? ''} onChange={(e) => setProperty({ ...property, [key]: e.target.value ? Number(e.target.value) : undefined })} className="input" /></Field>)}
            </div>
            <div className="mt-3">
              <Field label="Property pictures" hint="JPG, PNG or WebP · up to 5 MB each. Stored privately.">
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-paper px-3 py-3">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-soft text-emerald"><ImagePlus className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-[10.5px] font-semibold">{images.length ? `${images.length} picture${images.length === 1 ? '' : 's'} selected` : 'Add pictures of the property'}</span><span className="block text-[8.5px] text-muted">{images.length ? images.map((image) => image.name).join(', ') : 'Photos help you visualise and track the goal'}</span></span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => setImages(Array.from(e.target.files ?? []).slice(0, 8))} />
                </label>
              </Field>
            </div>
          </div>
        )}
        <Field label="Notes (optional)"><textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input resize-none" /></Field>
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10.5px] text-danger">{error}</p>}
        <p className="text-[9px] leading-4 text-muted">By creating a goal you acknowledge that Budget S Bank Savings & Goals is a planning tool and not a deposit account.</p>
      </form>
    </Modal>
  )
}

export function SavingsDetailPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [contribution, setContribution] = useState({ amount: '', contributed_at: new Date().toISOString().slice(0, 10), note: '' })
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imageCaption, setImageCaption] = useState('')
  const [imageBusy, setImageBusy] = useState(false)
  const { data: goal, isLoading } = useQuery({ queryKey: ['savings-goal', id], queryFn: async () => (await api.get(`/customer/savings-goals/${id}`)).data.data as SavingsGoal })

  if (isLoading || !goal) return <PageLoader label="Loading goal" />

  const record = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true)
    try {
      await api.post(`/customer/savings-goals/${goal.id}/contributions`, contribution)
      toast('Planned contribution recorded. No money moved.', 'success')
      setContribution({ amount: '', contributed_at: new Date().toISOString().slice(0, 10), note: '' })
      await queryClient.invalidateQueries({ queryKey: ['savings-goal', id] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  const uploadImage = async (event: FormEvent) => {
    event.preventDefault()
    if (!imageFile) return
    setImageBusy(true)
    const body = new FormData()
    body.append('image', imageFile)
    if (imageCaption) body.append('caption', imageCaption)
    try {
      await api.post(`/customer/savings-goals/${goal.id}/images`, body)
      toast('Property picture added.', 'success')
      setImageFile(null); setImageCaption('')
      await queryClient.invalidateQueries({ queryKey: ['savings-goal', id] })
      await queryClient.invalidateQueries({ queryKey: ['savings-goals'] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setImageBusy(false) }
  }

  const removeImage = async (imageId: number) => {
    setImageBusy(true)
    try {
      await api.delete(`/customer/savings-goals/${goal.id}/images/${imageId}`)
      toast('Property picture removed.', 'success')
      await queryClient.invalidateQueries({ queryKey: ['savings-goal', id] })
      await queryClient.invalidateQueries({ queryKey: ['savings-goals'] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setImageBusy(false) }
  }

  const changeStatus = async (status: string) => {
    setBusy(true)
    try {
      await api.post(`/customer/savings-goals/${goal.id}/status`, { status })
      toast(`Goal marked ${status}.`, 'success')
      await queryClient.invalidateQueries({ queryKey: ['savings-goal', id] })
      await queryClient.invalidateQueries({ queryKey: ['savings-goals'] })
    } catch (error) { toast(apiErrorMessage(error), 'error') } finally { setBusy(false) }
  }

  return (
    <div>
      <Link to="/portal/savings" className="mb-5 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" /> Savings & Goals</Link>
      <PageHeader title={goal.name} copy={`${titleCase(goal.category)} · target ${date(goal.target_date)}`} badge={<><StatusBadge status={goal.status} /><Badge tone="gold">Planner only</Badge></>} action={<button onClick={() => void downloadFile(`/customer/savings-goals/${goal.id}/summary`, `budget-s-${goal.reference}.csv`)} className="btn-outline !py-2.5 !text-[10.5px]"><Download className="h-3.5 w-3.5" /> Summary</button>} />

      <div className="grid gap-4 lg:grid-cols-[1fr_.72fr]">
        <div className="space-y-4">
          <div className="surface p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Planned to date</p><p className="display mt-1 text-[2.6rem] leading-none">{money(goal.planned_total)}</p><p className="mt-1 text-[10px] text-muted">of {money(goal.target_amount)} target</p></div><div className="sm:text-right"><p className="text-[9px] uppercase tracking-[0.13em] text-muted">Remaining</p><p className="mt-1 text-[18px] font-bold text-emerald">{money(goal.remaining_amount)}</p></div></div>
            <div className="mt-5"><Progress value={goal.progress_percent} label /></div>
            <div className="mt-5 grid grid-cols-3 gap-2">{[['Frequency', titleCase(goal.contribution_frequency)], ['Suggested', money(goal.suggested_contribution)], ['Target', date(goal.target_date, { month: 'short', year: 'numeric' })]].map(([label, value]) => <div key={label} className="rounded-lg bg-cream p-3"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[10.5px] font-bold">{value}</p></div>)}</div>
          </div>

          {goal.property_details && (
            <div className="surface p-5">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.13em]"><Wallet className="h-3.5 w-3.5 text-emerald" /> Property cost plan</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">{[['Property type', titleCase(goal.property_details.property_type ?? '—')], ['Location', goal.property_details.location ?? '—'], ['Estimated cost', goal.property_details.estimated_cost ? money(goal.property_details.estimated_cost) : '—'], ['Agency fee', goal.property_details.agency_fee ? money(goal.property_details.agency_fee) : '—'], ['Legal fee', goal.property_details.legal_fee ? money(goal.property_details.legal_fee) : '—'], ['Survey fee', goal.property_details.survey_fee ? money(goal.property_details.survey_fee) : '—']].map(([label, value]) => <div key={label} className="flex justify-between border-b py-2 text-[10.5px] last:border-0"><span className="text-muted">{label}</span><span className="font-semibold">{value}</span></div>)}</div>
            </div>
          )}

          <div className="surface p-5">
            <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.13em]"><ImagePlus className="h-3.5 w-3.5 text-emerald" /> Property pictures</p><span className="text-[9px] text-muted">{goal.images?.length ?? 0} saved</span></div>
            {goal.images?.length ? (
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {goal.images.map((image) => (
                  <figure key={image.id} className="group relative overflow-hidden rounded-lg border bg-cream">
                    <img src={`${apiBaseUrl}${image.url}`} alt={image.caption ?? goal.name} className="aspect-[4/3] w-full object-cover transition group-hover:scale-[1.02]" />
                    <figcaption className="truncate px-2.5 py-2 text-[8.5px] text-muted">{image.caption ?? image.original_name}</figcaption>
                    <button onClick={() => void removeImage(image.id)} disabled={imageBusy} className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-white/90 text-danger shadow-sm" aria-label="Remove picture"><Trash2 className="h-3 w-3" /></button>
                  </figure>
                ))}
              </div>
            ) : <p className="mt-3 rounded-lg bg-cream px-3 py-2 text-[9.5px] text-muted">No property pictures yet. Add a photo of the land, house or building project.</p>}
            <form onSubmit={uploadImage} className="mt-4 space-y-2.5 border-t pt-4">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-cream/40 px-3 py-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-soft text-emerald"><ImagePlus className="h-3.5 w-3.5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold">{imageFile ? imageFile.name : 'Add a property picture'}</span><span className="block text-[8px] text-muted">JPG, PNG or WebP · max 5 MB</span></span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} />
              </label>
              <div className="flex gap-2">
                <input value={imageCaption} onChange={(e) => setImageCaption(e.target.value)} className="input !py-2 !text-[10px]" placeholder="Caption (optional)" maxLength={120} />
                <button className="btn-dark shrink-0 !px-3 !py-2 !text-[10px]" disabled={!imageFile || imageBusy}>{imageBusy ? <Spinner /> : 'Add'}</button>
              </div>
            </form>
          </div>

          <div className="surface overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Contribution plan</p><span className="text-[9px] text-muted">{goal.contributions?.length ?? 0} entries</span></div>
            {goal.contributions?.length ? <div className="divide-y">{goal.contributions.map((item) => <div key={item.id} className="flex items-center gap-3 px-5 py-3.5"><span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-soft text-emerald"><CheckCircle2 className="h-3.5 w-3.5" /></span><div className="flex-1"><p className="text-[11px] font-semibold">{money(item.amount)}</p><p className="text-[9px] text-muted">{date(item.contributed_at)} · {item.note ?? 'Planned contribution'}</p></div><Badge tone="neutral">Planned</Badge></div>)}</div> : <div className="p-6 text-center text-[11px] text-muted">No planned contributions recorded yet.</div>}
          </div>
        </div>

        <div className="space-y-4">
          <form onSubmit={record} className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Record a plan entry</p>
            <p className="mt-1.5 text-[9.5px] leading-4 text-muted">This saves progress against your goal. It does not move money.</p>
            <div className="mt-4 space-y-3">
              <Field label="Amount"><input type="number" min={1} value={contribution.amount} onChange={(e) => setContribution({ ...contribution, amount: e.target.value })} required className="input" /></Field>
              <Field label="Date"><input type="date" max={new Date().toISOString().slice(0, 10)} value={contribution.contributed_at} onChange={(e) => setContribution({ ...contribution, contributed_at: e.target.value })} required className="input" /></Field>
              <Field label="Note"><input value={contribution.note} onChange={(e) => setContribution({ ...contribution, note: e.target.value })} className="input" placeholder="Optional" /></Field>
              <button className="btn-dark w-full" disabled={busy || !['active', 'paused'].includes(goal.status)}>{busy ? <Spinner /> : 'Add to plan'}</button>
            </div>
          </form>

          <div className="surface p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em]">Goal controls</p>
            <div className="mt-4 space-y-2">
              {goal.status === 'active' ? <button onClick={() => void changeStatus('paused')} className="btn-outline w-full !py-2.5 !text-[10.5px]"><Pause className="h-3.5 w-3.5" /> Pause goal</button> : goal.status === 'paused' ? <button onClick={() => void changeStatus('active')} className="btn-outline w-full !py-2.5 !text-[10.5px]"><Play className="h-3.5 w-3.5" /> Resume goal</button> : null}
              {goal.status !== 'completed' && <button onClick={() => void changeStatus('completed')} className="btn-outline w-full !py-2.5 !text-[10.5px]"><CheckCircle2 className="h-3.5 w-3.5" /> Mark completed</button>}
              <button onClick={() => void changeStatus('cancelled')} className="btn-ghost w-full !py-2.5 !text-[10.5px] !text-danger">Cancel goal</button>
            </div>
          </div>

          <div className="rounded-[1.1rem] border border-gold/25 bg-gold-soft/50 p-5"><div className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-[#8a6500]" /><p className="text-[10.5px] font-bold">Contribution rhythm</p></div><p className="mt-1.5 text-[9.5px] leading-4 text-muted">A suggested {money(goal.suggested_contribution)} per {goal.contribution_frequency.replace('ly', '')} would move you toward the target, based on the amount remaining and the time left.</p></div>
        </div>
      </div>
    </div>
  )
}
