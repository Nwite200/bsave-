import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '../lib/format'
import { Capacitor } from '@capacitor/core'

const REPLAY_EVENT = 'budget-s:replay-intro'
const WORD = 'BUDGET S BANK'

/**
 * Animated app launch screen. It runs on every full application load (not on
 * SPA route changes) and can be replayed from anywhere by dispatching the
 * replay event. The mark, wordmark, tagline, coins and loading rail all
 * animate in sequence; reduced-motion users see the finished lockup.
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
    timers.current.push(window.setTimeout(() => setLeaving(true), native ? 1700 : 2650))
    timers.current.push(window.setTimeout(() => {
      setVisible(false)
      document.documentElement.classList.remove('intro-active')
    }, native ? 2150 : 3220))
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
    <div className={cn('app-splash', leaving && 'is-leaving')} role="status" aria-label="Budget S Bank is opening">
      <div className="app-splash-grid" aria-hidden="true" />
      <div className="app-splash-glow" aria-hidden="true" />
      <span className="app-splash-orbit" aria-hidden="true" />
      <span className="app-splash-orbit o2" aria-hidden="true" />

      <span className="app-splash-coin c1" aria-hidden="true">₦</span>
      <span className="app-splash-coin c2" aria-hidden="true">₦</span>
      <span className="app-splash-coin c3" aria-hidden="true">₦</span>

      <div className="app-splash-content">
        <div className="app-splash-mark">
          <img src="/brand/budget-save-mark.png" alt="" draggable={false} />
          <span className="app-splash-shine" aria-hidden="true" />
        </div>

        <div className="app-splash-word" aria-hidden="true">
          {WORD.split('').map((letter, index) => {
            if (letter === ' ') return <span key={`gap-${index}`} className="gap" style={{ animationDelay: `${0.46 + index * 0.045}s` }} />
            return (
              <span
                key={`${letter}-${index}`}
                className={cn(letter === 'S' && 'gold')}
                style={{ animationDelay: `${0.46 + index * 0.045}s` }}
              >
                {letter}
              </span>
            )
          })}
        </div>
        <span className="sr-only">Budget S Bank</span>

        <p className="app-splash-tag">Banking that moves with you.</p>
        <div className="app-splash-rule" aria-hidden="true" />

        <div className="app-splash-loader" aria-hidden="true"><span /></div>
        <p className="app-splash-note">Secured · Simulation environment</p>
      </div>

      <p className="app-splash-caption">Plan better · Save smarter · Grow steadily</p>
      <button onClick={finish} className="app-splash-skip" aria-label="Skip animation">Skip</button>
    </div>
  )
}

export function replayBrandIntro() {
  window.dispatchEvent(new Event(REPLAY_EVENT))
}
