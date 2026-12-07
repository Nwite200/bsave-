import { cloneElement, isValidElement, useId, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Inbox, Loader2, X } from 'lucide-react'
import { cn, statusTone } from '../lib/format'

export function Button({ className, variant = 'primary', size = 'md', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'gold' | 'outline' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}) {
  const variants = {
    primary: 'btn-primary', dark: 'btn-dark', gold: 'btn-gold', outline: 'btn-outline', ghost: 'btn-ghost', danger: 'btn-danger',
  }
  const sizes = { sm: '!px-3.5 !py-2 !text-[12px]', md: '', lg: '!px-6 !py-3.5 !text-[14px]' }
  return <button className={cn(variants[variant], sizes[size], className)} {...props} />
}

export function LinkButton({ to, children, className, variant = 'primary', size = 'md' }: { to: string; children: ReactNode; className?: string; variant?: 'primary' | 'dark' | 'gold' | 'outline' | 'ghost'; size?: 'sm' | 'md' | 'lg' }) {
  const variants = { primary: 'btn-primary', dark: 'btn-dark', gold: 'btn-gold', outline: 'btn-outline', ghost: 'btn-ghost' }
  const sizes = { sm: '!px-3.5 !py-2 !text-[12px]', md: '', lg: '!px-6 !py-3.5 !text-[14px]' }
  return <Link to={to} className={cn(variants[variant], sizes[size], className)}>{children}</Link>
}

export function Badge({ children, tone = 'neutral', dot = false, className }: { children: ReactNode; tone?: 'green' | 'gold' | 'red' | 'neutral' | 'blue'; dot?: boolean; className?: string }) {
  const tones = {
    green: 'border-emerald/15 bg-emerald-soft text-emerald-deep',
    gold: 'border-gold/20 bg-gold-soft text-[#8a6500]',
    red: 'border-danger/15 bg-danger/5 text-danger',
    neutral: 'border-line bg-cream text-muted',
    blue: 'border-[#b9d4ea] bg-[#edf5fb] text-[#225b86]',
  }
  return (
    <span className={cn('badge', tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function StatusBadge({ status }: { status?: string | null }) {
  return <Badge tone={statusTone(status)} dot>{String(status ?? 'unknown').replaceAll('_', ' ')}</Badge>
}

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('surface', className)} {...rest}>{children}</div>
}

export function Field({ label, hint, error, children, className }: { label?: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  const generatedId = useId()
  const nativeControl = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type)
  const existingId = nativeControl ? (children.props as { id?: string }).id : undefined
  const controlId = nativeControl ? (existingId ?? generatedId) : undefined
  const control = nativeControl
    ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
    : children

  return (
    <div className={className}>
      {label && <label htmlFor={controlId} className="label">{label}</label>}
      {control}
      {error ? <p className="mt-1.5 text-[11px] font-medium text-danger">{error}</p> : hint ? <p className="mt-1.5 text-[11px] text-muted">{hint}</p> : null}
    </div>
  )
}

export function SectionHeading({ eyebrow, title, copy, align = 'left', action }: { eyebrow?: string; title: ReactNode; copy?: ReactNode; align?: 'left' | 'center'; action?: ReactNode }) {
  return (
    <div data-reveal className={cn('flex flex-col gap-5 md:flex-row md:items-end md:justify-between', align === 'center' && 'md:flex-col md:items-center')}>
      <div className={cn('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
        {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
        <h2 className="display text-[2.1rem] leading-[1.02] sm:text-[2.8rem] lg:text-[3.2rem]">{title}</h2>
        {copy && <p className="mt-4 max-w-xl text-[14px] leading-7 text-muted">{copy}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, copy, action, badge }: { title: string; copy?: string; action?: ReactNode; badge?: ReactNode }) {
  return (
    <div data-reveal className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div className="mb-2 flex items-center gap-2">{badge}</div>
        <h1 className="display text-[2rem] leading-none sm:text-[2.55rem]">{title}</h1>
        {copy && <p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted">{copy}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  )
}

export function StatCard({ label, value, hint, icon, tone = 'default', trend }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode; tone?: 'default' | 'green' | 'gold' | 'red' | 'dark'; trend?: ReactNode }) {
  const tones = {
    default: 'bg-paper', green: 'bg-emerald-soft/50', gold: 'bg-gold-soft/60', red: 'bg-danger/[0.035]', dark: 'bg-ink text-white',
  }
  return (
    <div className={cn('relative overflow-hidden rounded-[1.15rem] border p-5', tones[tone])}>
      <div className="flex items-start justify-between gap-3">
        <p className={cn('text-[10px] font-bold uppercase tracking-[0.13em]', tone === 'dark' ? 'text-white/55' : 'text-muted')}>{label}</p>
        {icon && <span className={cn('grid h-8 w-8 place-items-center rounded-full border', tone === 'dark' ? 'border-white/15 text-gold' : 'border-line bg-white/70 text-emerald')}>{icon}</span>}
      </div>
      <div className={cn('stat-number mt-4', tone === 'dark' && 'text-white')}>{value}</div>
      <div className="mt-2 flex items-center gap-2">
        {trend}
        {hint && <p className={cn('text-[11px]', tone === 'dark' ? 'text-white/55' : 'text-muted')}>{hint}</p>}
      </div>
    </div>
  )
}

export function Modal({ open, onClose, title, children, width = 'max-w-lg', footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string; footer?: ReactNode }) {
  const id = useId()
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby={id} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={cn('max-h-[92vh] w-full overflow-y-auto rounded-t-[1.5rem] bg-paper shadow-2xl sm:rounded-[1.5rem]', width)}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-paper/95 px-6 py-4 backdrop-blur">
          <h3 id={id} className="text-[15px] font-bold">{title}</h3>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-cream hover:text-ink" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-paper/95 px-6 py-4 backdrop-blur">{footer}</div>}
      </div>
    </div>
  )
}

export function EmptyState({ title, copy, action, icon }: { title: string; copy?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[1.15rem] border border-dashed border-line bg-paper/60 px-6 py-14 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-full border bg-cream text-emerald">{icon ?? <Inbox className="h-5 w-5" />}</div>
      <p className="text-[15px] font-bold">{title}</p>
      {copy && <p className="mt-1.5 max-w-sm text-[12px] leading-6 text-muted">{copy}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin', className)} />
}

export function PageLoader({ label = 'Loading workspace' }: { label?: string }) {
  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center gap-4">
      <div className="relative grid h-14 w-14 place-items-center rounded-2xl bg-emerald text-white">
        <span className="text-xl font-extrabold">S</span>
        <span className="absolute inset-0 animate-ping rounded-2xl border border-emerald/30" />
      </div>
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-muted">{label}</p>
    </div>
  )
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="table-wrap p-4">
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-10 w-full" />)}
      </div>
    </div>
  )
}

export function Pagination({ page, lastPage, total, onPage }: { page: number; lastPage: number; total?: number; onPage: (page: number) => void }) {
  if (lastPage <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-between text-[12px] text-muted">
      <span>{total !== undefined ? `${total} records` : `Page ${page} of ${lastPage}`}</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span className="px-2 font-semibold text-ink">{page} / {lastPage}</span>
        <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  )
}

export function Progress({ value, tone = 'green', label }: { value: number; tone?: 'green' | 'gold'; label?: boolean }) {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-line/80">
        <div className={cn('h-full rounded-full transition-all duration-700', tone === 'green' ? 'bg-emerald' : 'bg-gold')} style={{ width: `${clamped}%` }} />
      </div>
      {label && <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{clamped.toFixed(1)}% complete</p>}
    </div>
  )
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'success' | 'danger'; title?: string; children: ReactNode }) {
  const config = {
    info: { box: 'border-[#c7dbe8] bg-[#f2f8fc] text-[#1d4f70]', icon: <AlertTriangle className="h-4 w-4" /> },
    warning: { box: 'border-gold/30 bg-gold-soft/70 text-[#715200]', icon: <AlertTriangle className="h-4 w-4" /> },
    success: { box: 'border-emerald/20 bg-emerald-soft/70 text-emerald-deep', icon: <CheckCircle2 className="h-4 w-4" /> },
    danger: { box: 'border-danger/20 bg-danger/5 text-danger', icon: <AlertTriangle className="h-4 w-4" /> },
  }[tone]
  return (
    <div className={cn('flex gap-3 rounded-xl border px-4 py-3.5', config.box)}>
      <span className="mt-0.5 shrink-0">{config.icon}</span>
      <div className="text-[12px] leading-5">
        {title && <p className="mb-0.5 font-bold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  )
}

export function Tabs({ tabs, active, onChange }: { tabs: Array<{ key: string; label: string; count?: number }>; active: string; onChange: (key: string) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b pb-px">
      {tabs.map((tab) => (
        <button key={tab.key} onClick={() => onChange(tab.key)} className={cn('relative shrink-0 px-4 py-3 text-[12px] font-semibold transition', active === tab.key ? 'text-emerald' : 'text-muted hover:text-ink')}>
          {tab.label}
          {tab.count !== undefined && <span className="ml-1.5 rounded-full bg-cream px-1.5 py-0.5 text-[10px]">{tab.count}</span>}
          {active === tab.key && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-emerald" />}
        </button>
      ))}
    </div>
  )
}
