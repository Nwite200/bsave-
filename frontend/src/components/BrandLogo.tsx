import { useId, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '../lib/format'

interface Props {
  to?: string
  size?: 'sm' | 'md' | 'lg'
  wordmark?: boolean
  variant?: 'dark' | 'light'
  className?: string
  onClick?: () => void
}

export function BrandLogo({ to = '/', size = 'md', wordmark = true, variant = 'dark', className, onClick }: Props) {
  const [celebrating, setCelebrating] = useState(false)
  const rawId = useId()
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '')
  const dimensions = size === 'sm' ? 36 : size === 'lg' ? 64 : 46
  const wordSize = size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-[27px]' : 'text-[21px]'

  const celebrate = (event: MouseEvent<HTMLAnchorElement>) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      onClick?.()
      return
    }
    if (!celebrating) {
      setCelebrating(true)
      window.setTimeout(() => setCelebrating(false), 820)
    }
    onClick?.()
    event.currentTarget.blur()
  }

  return (
    <Link
      to={to}
      onClick={celebrate}
      aria-label="Budget S home"
      className={cn('brand-logo group inline-flex items-center gap-3 rounded-lg', celebrating && 'is-celebrating', className)}
    >
      <span className="relative inline-block" style={{ width: dimensions, height: dimensions }}>
        <svg viewBox="0 0 64 64" className="logo-mark h-full w-full" role="img" aria-hidden="true">
          <defs>
            <linearGradient id={`emerald${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0a8c50" />
              <stop offset="55%" stopColor="#087A45" />
              <stop offset="100%" stopColor="#05492b" />
            </linearGradient>
            <linearGradient id={`gold${uid}`} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#c98a00" />
              <stop offset="48%" stopColor="#E6A800" />
              <stop offset="100%" stopColor="#ffd772" />
            </linearGradient>
            <linearGradient id={`sheen${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="48%" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`clip${uid}`}>
              <rect x="2" y="2" width="60" height="60" rx="17" />
            </clipPath>
          </defs>

          <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#emerald${uid})`} />
          <path d="M2 46c13 8 30 12 60 2v-9c-23 9-42 7-60-3z" fill="#ffffff" opacity="0.055" clipPath={`url(#clip${uid})`} />

          <g clipPath={`url(#clip${uid})`}>
            <path className="arrow" d="M15 44c15 1 24-3 31-13" fill="none" stroke={`url(#gold${uid})`} strokeWidth="5" strokeLinecap="round" />
            <path className="arrow" d="M40 31l8-5 1 10" fill={`url(#gold${uid})`} />
          </g>

          <path d="M42 17c-4-4-11-4-16 0-6 5-5 12 1 16l8 6c4 3 3 8-2 9-5 2-10 0-13-3" fill="none" stroke="#ffffff" strokeWidth="6.4" strokeLinecap="round" />
          <path d="M42 17c-4-4-11-4-16 0-6 5-5 12 1 16l8 6c4 3 3 8-2 9-5 2-10 0-13-3" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="9.5" strokeLinecap="round" />

          <g className="coin" transform="translate(43 16)">
            <circle r="9.4" fill={`url(#gold${uid})`} />
            <circle r="7.3" fill="none" stroke="#7a5200" strokeOpacity="0.35" strokeWidth=".8" />
            <text x="0" y="3.2" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#ffffff" fontFamily="Manrope, sans-serif">₦</text>
          </g>

          <circle className="sparkle" cx="51" cy="41" r="1.6" fill="#ffd772" style={{ transformOrigin: '51px 41px' }} />
          <circle className="sparkle" cx="11" cy="17" r="1.3" fill="#ffffff" opacity="0.8" style={{ transformOrigin: '11px 17px', animationDelay: '80ms' }} />

          <rect className="sweep" x="0" y="0" width="22" height="64" fill={`url(#sheen${uid})`} transform="skewX(-18)" />
        </svg>
      </span>
      {wordmark && (
        <span className={cn('leading-none tracking-[-0.045em]', wordSize, variant === 'light' ? 'text-white' : 'text-ink')}>
          <span className="font-extrabold">BUDGET</span>{' '}
          <span className="font-extrabold text-gold">S</span>
        </span>
      )}
    </Link>
  )
}
