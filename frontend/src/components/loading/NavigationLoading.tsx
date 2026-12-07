import { useEffect, useRef } from 'react'
import { useIsFetching } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { globalLoading, messageForPath } from './loadingBus'

/** Wires internal navigation into the global loader and waits for query activity. */
export function NavigationLoading() {
  const location = useLocation()
  const fetching = useIsFetching()
  const active = useRef(false)
  const first = useRef(true)
  const stopTimer = useRef<number | null>(null)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest('a')
      if (!link) return
      const href = link.getAttribute('href')
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return
      if (link.target === '_blank' || link.hasAttribute('download')) return
      let url: URL
      try { url = new URL(href, window.location.origin) } catch { return }
      if (url.origin !== window.location.origin) return
      if (`${url.pathname}${url.search}` === `${window.location.pathname}${window.location.search}`) return
      if (active.current) return
      active.current = true
      globalLoading.start(messageForPath(url.pathname), 'full')
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!active.current) {
      active.current = true
      globalLoading.start(messageForPath(location.pathname), 'full')
    }
  }, [location.pathname])

  useEffect(() => {
    if (!active.current) return
    if (stopTimer.current) window.clearTimeout(stopTimer.current)
    if (fetching > 0) return

    stopTimer.current = window.setTimeout(() => {
      if (!active.current) return
      active.current = false
      globalLoading.stop()
    }, 280)

    return () => {
      if (stopTimer.current) window.clearTimeout(stopTimer.current)
    }
  }, [location.pathname, fetching])

  return null
}
