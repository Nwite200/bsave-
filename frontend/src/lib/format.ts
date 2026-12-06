import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const ngn = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const ngnCompact = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  notation: 'compact',
  maximumFractionDigits: 1,
})

export function money(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  return ngn.format(Number(value))
}

export function moneyCompact(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  return ngnCompact.format(Number(value))
}

export function number(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat('en-NG').format(Number(value))
}

export function percent(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${Number(value).toFixed(1)}%`
}

export function date(value: string | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-NG', options ?? { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value))
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '—'
  const seconds = Math.floor((Date.now() - new Date(value).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`
  return date(value)
}

export function titleCase(value: string | null | undefined): string {
  if (!value) return '—'
  return value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function initials(name?: string | null): string {
  if (!name) return 'BS'
  return name.split(' ').filter(Boolean).slice(0, 2).map((n) => n[0]?.toUpperCase()).join('')
}

export function statusTone(status?: string | null): 'green' | 'gold' | 'red' | 'neutral' | 'blue' {
  const map: Record<string, 'green' | 'gold' | 'red' | 'neutral' | 'blue'> = {
    active: 'green', verified: 'green', paid: 'green', approved: 'green', completed: 'green', confirmed: 'green', resolved: 'green', held: 'green', sent: 'green',
    pending: 'gold', partially_repaid: 'gold', under_review: 'gold', awaiting_acceptance: 'gold', awaiting_disbursement: 'gold', info_required: 'gold', partial: 'gold', queued: 'gold', in_review: 'gold', refund_pending: 'gold',
    overdue: 'red', rejected: 'red', failed: 'red', reversed: 'red', cancelled: 'red', written_off: 'red', open: 'red',
    not_started: 'neutral', draft: 'neutral', closed: 'neutral', refunded: 'neutral', submitted: 'blue', pending_kyc: 'gold', active_loan: 'green',
  }
  return map[status ?? ''] ?? 'neutral'
}

export const NIGERIAN_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
]
