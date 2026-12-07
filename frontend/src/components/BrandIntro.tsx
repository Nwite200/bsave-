import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '../lib/format'
import { Capacitor } from '@capacitor/core'

const REPLAY_EVENT = 'budget-s:replay-intro'

/**
 * Brand reveal. It runs on every full application load (not on SPA route
 * changes) and can be replayed instantly from the footer or any component
 * dispatching the replay event. Reduced-motion users see the static lockup
 * for the same duration, with no movement.
 */
export function BrandIntro() {
  const [visible, setVisible] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const timers = useRef<number[]>([])

  const clearTimers = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    timers.current = []
  }, [])

  const start = useCallback(() => {
    clearTimers()
    setLeaving(false)
    setVisible(true)
    document.documentElement.classList.add('intro-active')

    const native = Capacitor.isNativePlatform()
    timers.current.push(window.setTimeout(() => setLeaving(true), native ? 1550 : 2750))
    timers.current.push(window.setTimeout(() => {
      setVisible(false)
      document.documentElement.classList.remove('intro-active')
    }, native ? 1900 : 3200))
  }, [clearTimers])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('nointro') === '1') return

    // On Android the native splash owns the first ~420ms. Start the animated
    // reveal as the splash hands over so the logo animation is fully seen.
    const initial = window.setTimeout(start, Capacitor.isNativePlatform() ? 380 : 0)
    const replay = () => start()
    window.addEventListener(REPLAY_EVENT, replay)

    return () => {
      window.clearTimeout(initial)
      window.removeEventListener(REPLAY_EVENT, replay)
      clearTimers()
      document.documentElement.classList.remove('intro-active')
    }
  }, [start, clearTimers])

  if (!visible) return null

  const finish = () => {
    clearTimers()
    setLeaving(true)
    timers.current.push(window.setTimeout(() => {
      setVisible(false)
      document.documentElement.classList.remove('intro-active')
    }, 420))
  }

  return (
    <div className={cn('brand-intro', leaving && 'is-leaving')} role="status" aria-label="Budget S Bank is loading">
      <div className="brand-intro-grid" aria-hidden="true" />
      <div className="brand-intro-glow" aria-hidden="true" />
      <div className="brand-intro-content">
        <div className="brand-intro-stage">
          <span className="brand-intro-ring" aria-hidden="true" />
          <div className="brand-intro-logo-wrap">
            <img src="/brand/budget-save-logo.png" alt="Budget S Bankave" className="brand-intro-logo" draggable={false} />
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
        <p className="brand-intro-tagline">Plan Better. Save Smarter. Grow Financially.</p>
        <div className="brand-intro-rule" aria-hidden="true"><span /></div>
        <p className="brand-intro-note">A clearer financial operating system</p>
      </div>
      <button onClick={finish} className="brand-intro-skip" aria-label="Skip brand introduction">Skip intro</button>
    </div>
  )
}

export function replayBrandIntro() {
  window.dispatchEvent(new Event(REPLAY_EVENT))
}
