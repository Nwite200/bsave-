import { useEffect, useState } from 'react'
import { cn } from '../lib/format'

const SESSION_KEY = 'budget_s_intro_shown_v1'

/**
 * One-time premium brand reveal. It runs on a fresh session only, never on
 * internal route changes. Reduced-motion users receive a short static fade.
 */
export function BrandIntro() {
  const [visible, setVisible] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const forced = params.get('intro') === '1'
    const skipped = params.get('nointro') === '1' || sessionStorage.getItem('budget_s_intro_skipped_v1') === '1'
    if (skipped && !forced) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setVisible(true)
    document.documentElement.classList.add('intro-active')

    const hide = window.setTimeout(() => setLeaving(true), reduced ? 420 : 2750)
    const remove = window.setTimeout(() => {
      setVisible(false)
      sessionStorage.removeItem(SESSION_KEY)
      document.documentElement.classList.remove('intro-active')
    }, reduced ? 760 : 3200)

    return () => {
      window.clearTimeout(hide)
      window.clearTimeout(remove)
      document.documentElement.classList.remove('intro-active')
    }
  }, [])

  if (!visible) return null

  const finish = () => {
    setLeaving(true)
    window.setTimeout(() => {
      setVisible(false)
      sessionStorage.removeItem(SESSION_KEY)
      document.documentElement.classList.remove('intro-active')
    }, 420)
  }

  return (
    <div className={cn('brand-intro', leaving && 'is-leaving')} role="status" aria-label="Budget S is loading">
      <div className="brand-intro-grid" aria-hidden="true" />
      <div className="brand-intro-glow" aria-hidden="true" />
      <div className="brand-intro-content">
        <div className="brand-intro-stage">
          <span className="brand-intro-ring" aria-hidden="true" />
          <div className="brand-intro-logo-wrap">
            <img src="/brand/budget-save-logo.png" alt="Budget Save" className="brand-intro-logo" draggable={false} />
            <span className="brand-intro-shimmer" aria-hidden="true" />
          </div>
          <span className="brand-intro-arrow" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M7 24 23 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M12 7h13v13" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="brand-intro-spark s1" aria-hidden="true" />
          <span className="brand-intro-spark s2" aria-hidden="true" />
          <span className="brand-intro-spark s3" aria-hidden="true" />
        </div>
        <p className="brand-intro-tagline">Plan boldly. Borrow responsibly. Grow steadily.</p>
        <div className="brand-intro-rule" aria-hidden="true"><span /></div>
        <p className="brand-intro-note">A clearer financial operating system</p>
      </div>
      <button onClick={finish} className="brand-intro-skip" aria-label="Skip brand introduction">Skip intro</button>
    </div>
  )
}
