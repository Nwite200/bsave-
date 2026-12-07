import { useState, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cn } from '../lib/format'
import { playLogoBurst } from './LogoBurst'

interface Props {
  to?: string
  size?: 'sm' | 'md' | 'lg'
  wordmark?: boolean
  variant?: 'dark' | 'light'
  full?: boolean
  className?: string
  onClick?: () => void
}

/**
 * Centralised Budget S brand component.
 *
 * The original Budget Save artwork is used unchanged. Derivative PNGs only trim
 * the white canvas; the mark is never redrawn or replaced with a generic icon.
 * Clicking replays the animation and keeps the logo accessible.
 */
export function BrandLogo({ to = '/', size = 'md', wordmark = true, variant = 'dark', full = false, className, onClick }: Props) {
  const [celebrating, setCelebrating] = useState(false)
  const navigate = useNavigate()
  const markDimensions = size === 'sm' ? 38 : size === 'lg' ? 60 : 46
  const fullHeight = size === 'sm' ? 84 : size === 'lg' ? 176 : 124
  const wordSize = size === 'sm' ? 'text-[16px]' : size === 'lg' ? 'text-[26px]' : 'text-[20px]'

  const celebrate = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      onClick?.()
      return
    }

    event.preventDefault()
    onClick?.()
    event.currentTarget.blur()
    if (celebrating) return

    setCelebrating(true)
    playLogoBurst()
    window.setTimeout(() => {
      setCelebrating(false)
      navigate(to)
    }, 780)
  }

  return (
    <Link
      to={to}
      onClick={celebrate}
      aria-label="Budget S home"
      className={cn('brand-logo group inline-flex min-h-11 items-center gap-2.5 rounded-lg', celebrating && 'is-celebrating', full && 'brand-logo-full', className)}
    >
      <span
        className={cn(
          'brand-image-shell relative inline-grid shrink-0 place-items-center',
          variant === 'light' ? 'brand-plate bg-white' : 'brand-on-light',
          full && 'brand-lockup-shell',
        )}
        style={full ? { height: fullHeight } : { width: markDimensions, height: markDimensions }}
      >
        <span className="brand-glow" aria-hidden="true" />
        <img
          src={full ? '/brand/budget-save-logo.png' : '/brand/budget-save-mark.png'}
          alt="Budget S Bank logo"
          className={cn('brand-image relative z-[2]', full ? 'w-auto' : 'h-full w-full')}
          style={full ? { height: fullHeight, width: 'auto', maxWidth: '100%' } : undefined}
          draggable={false}
        />
        <span className="brand-shimmer" aria-hidden="true" />
        <span className="brand-reflection" aria-hidden="true" />
        <span className="brand-arrow" aria-hidden="true">
          <svg viewBox="0 0 22 22" fill="none">
            <path d="M4 17 16 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M8 4h9v9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="brand-sparkle sparkle-a" aria-hidden="true" />
        <span className="brand-sparkle sparkle-b" aria-hidden="true" />
        <span className="brand-sparkle sparkle-c" aria-hidden="true" />
        <span className="sr-only" aria-live="polite">{celebrating ? 'Budget S Bank logo animation' : ''}</span>
      </span>

      {wordmark && !full && (
        <span className={cn('brand-word leading-none tracking-[-0.045em]', wordSize, variant === 'light' ? 'text-white' : 'text-ink')}>
          <span className="font-extrabold">BUDGET</span>{' '}
          <span className="font-extrabold text-gold">S-BANK</span>
        </span>
      )}
    </Link>
  )
}
