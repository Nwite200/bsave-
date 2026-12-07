import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cn } from '../../lib/format'
import { registerLoadingBridge } from './loadingBus'

type Variant = 'full' | 'compact'
interface LoadingState { visible: boolean; message: string; variant: Variant }
interface ContextValue {
  start: (message: string, variant?: Variant) => void
  stop: () => void
  track: <T>(message: string, task: () => Promise<T>, variant?: Variant) => Promise<T>
}
const LoadingContext = createContext<ContextValue | null>(null)

const SHOW_DELAY = 160
const MIN_VISIBLE = 700
const MAX_VISIBLE = 25_000

export function BudgetSLoadingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LoadingState>({ visible: false, message: 'Budget S Bank is working...', variant: 'full' })
  const count = useRef(0)
  const visible = useRef(false)
  const shownAt = useRef(0)
  const variant = useRef<Variant>('full')
  const message = useRef('Budget S Bank is working...')
  const showTimer = useRef<number | null>(null)
  const hideTimer = useRef<number | null>(null)
  const maxTimer = useRef<number | null>(null)
  const safety = useRef<number | null>(null)

  const clear = (ref: React.MutableRefObject<number | null>) => {
    if (ref.current) window.clearTimeout(ref.current)
    ref.current = null
  }

  const reveal = useCallback(() => {
    if (visible.current) return
    visible.current = true
    shownAt.current = Date.now()
    setState({ visible: true, message: message.current, variant: variant.current })
    clear(maxTimer)
    maxTimer.current = window.setTimeout(() => {
      count.current = 0
      visible.current = false
      setState((current) => ({ ...current, visible: false }))
    }, MAX_VISIBLE)
  }, [])

  const start = useCallback((nextMessage: string, nextVariant: Variant = 'full') => {
    count.current += 1
    message.current = nextMessage
    if (nextVariant === 'full') variant.current = 'full'
    else if (variant.current !== 'full') variant.current = 'compact'
    clear(hideTimer)
    const urgent = /thinking|voice|report|export|loan application|documents|verifying/i.test(nextMessage)
    if (visible.current) {
      setState({ visible: true, message: nextMessage, variant: variant.current })
    } else if (!showTimer.current) {
      showTimer.current = window.setTimeout(() => {
        showTimer.current = null
        if (count.current > 0) reveal()
      }, urgent ? 0 : SHOW_DELAY)
    }
  }, [reveal])

  const stop = useCallback(() => {
    count.current = Math.max(0, count.current - 1)
    if (count.current > 0) return
    clear(showTimer)
    if (!visible.current) return
    const elapsed = Date.now() - shownAt.current
    const wait = Math.max(0, MIN_VISIBLE - elapsed)
    clear(hideTimer)
    hideTimer.current = window.setTimeout(() => {
      visible.current = false
      variant.current = 'full'
      message.current = 'Budget S Bank is working...'
      clear(maxTimer)
      setState((current) => ({ ...current, visible: false }))
    }, wait)
  }, [])

  const track = useCallback(async <T,>(nextMessage: string, task: () => Promise<T>, nextVariant: Variant = 'full') => {
    start(nextMessage, nextVariant)
    try {
      return await task()
    } finally {
      stop()
    }
  }, [start, stop])

  useEffect(() => {
    registerLoadingBridge(start, stop)
    return () => registerLoadingBridge(() => undefined, () => undefined)
  }, [start, stop])

  useEffect(() => {
    safety.current = window.setInterval(() => {
      if (count.current === 0 && visible.current) {
        visible.current = false
        setState((current) => ({ ...current, visible: false }))
      }
    }, 10_000)
    return () => {
      if (safety.current) window.clearInterval(safety.current)
      clear(showTimer); clear(hideTimer); clear(maxTimer)
    }
  }, [])

  const value = useMemo(() => ({ start, stop, track }), [start, stop, track])

  return (
    <LoadingContext.Provider value={value}>
      {children}
      {state.visible && (
        <div
          className={cn('budget-loader', state.variant === 'full' ? 'budget-loader-full' : 'budget-loader-compact')}
          role="status"
          aria-live="polite"
          aria-label={state.message}
        >
          {state.variant === 'full' && <div className="loader-backdrop" aria-hidden="true" />}
          <div className="loader-louvre" aria-hidden="true" />
          <div className="loader-glow" aria-hidden="true" />
          <div className="loader-card">
            <span className="loader-orbit loader-orbit-a" aria-hidden="true" />
            <span className="loader-orbit loader-orbit-b" aria-hidden="true" />
            <div className="loader-logo-wrap">
              <img src={state.variant === 'full' ? '/brand/budget-save-logo.png' : '/brand/budget-save-mark.png'} alt="Budget S Bank" className="loader-logo" draggable={false} />
              <span className="loader-shimmer" aria-hidden="true" />
            </div>
            <span className="loader-arrow" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M5 19 18 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M9 5h10v10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            <div className="loader-copy">
              <p>{state.message}</p>
              <span className="loader-dots" aria-hidden="true"><i /><i /><i /></span>
            </div>
          </div>
        </div>
      )}
    </LoadingContext.Provider>
  )
}

export function useGlobalLoading() {
  const context = useContext(LoadingContext)
  if (!context) throw new Error('useGlobalLoading must be used inside BudgetSLoadingProvider')
  return context
}
