import { useEffect, useRef, useState } from 'react'

const EVENT = 'budget-s:logo-burst'

/** Short, premium logo celebration shown on every deliberate logo click. */
export function LogoBurst() {
  const [visible, setVisible] = useState(false)
  const [burstKey, setBurstKey] = useState(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const show = () => {
      timers.current.forEach((timer) => window.clearTimeout(timer))
      timers.current = []
      setBurstKey((key) => key + 1)
      setVisible(true)
      timers.current.push(window.setTimeout(() => setVisible(false), 900))
    }
    window.addEventListener(EVENT, show)
    return () => {
      window.removeEventListener(EVENT, show)
      timers.current.forEach((timer) => window.clearTimeout(timer))
    }
  }, [])

  if (!visible) return null

  return (
    <div key={burstKey} className="logo-burst no-print" aria-hidden="true">
      <div className="logo-burst-louvre" />
      <div className="logo-burst-glow" />
      <span className="logo-burst-orbit orbit-a" />
      <span className="logo-burst-orbit orbit-b" />
      <div className="logo-burst-mark">
        <img src="/brand/budget-save-logo.png" alt="" className="logo-burst-logo" draggable={false} />
        <span className="logo-burst-shimmer" />
      </div>
    </div>
  )
}

export function playLogoBurst() {
  window.dispatchEvent(new Event(EVENT))
}
