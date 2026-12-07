import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Page-wide restrained motion. Adds viewport reveals to [data-reveal] and
 * staggered children of [data-reveal-stagger], a thin progress rail, and
 * optional parallax on [data-parallax]. No layout-affecting animation.
 */
export function ScrollMotion() {
  const progress = useRef<HTMLSpanElement>(null)
  const location = useLocation()

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.documentElement.classList.add('js-motion')

    if (reduce) {
      document.querySelectorAll('[data-reveal], [data-reveal-stagger] > *').forEach((el) => el.classList.add('is-revealed'))
      document.documentElement.classList.remove('js-motion')
      return
    }

    const observed: Element[] = []
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed')
          observer.unobserve(entry.target)
        }
      })
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })

    document.querySelectorAll('[data-reveal]').forEach((el) => {
      el.classList.add('reveal-item')
      observer.observe(el)
      observed.push(el)
    })

    document.querySelectorAll('[data-auto-reveal] .surface').forEach((el, index) => {
      if (el.classList.contains('reveal-item')) return
      el.classList.add('reveal-item')
      ;(el as HTMLElement).style.transitionDelay = `${Math.min(index, 6) * 45}ms`
      observer.observe(el)
      observed.push(el)
    })

    document.querySelectorAll('[data-reveal-stagger]').forEach((container) => {
      Array.from(container.children).forEach((child, index) => {
        if (!(child instanceof HTMLElement)) return
        child.classList.add('reveal-item')
        child.style.transitionDelay = `${Math.min(index, 7) * 55}ms`
        observer.observe(child)
        observed.push(child)
      })
    })

    let frame = 0
    const ballast = document.querySelectorAll<HTMLElement>('[data-parallax]')

    const update = () => {
      frame = 0
      if (progress.current) {
        const max = document.documentElement.scrollHeight - window.innerHeight
        const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
        progress.current.style.transform = `scaleX(${ratio})`
      }
      ballast.forEach((el) => {
        const rect = el.getBoundingClientRect()
        const speed = Number(el.dataset.parallax ?? 0.08)
        const offset = (window.innerHeight / 2 - (rect.top + rect.height / 2)) * speed
        el.style.transform = `translate3d(0, ${Math.max(-60, Math.min(60, offset))}px, 0)`
      })
    }
    const request = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', request)

    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
      if (frame) cancelAnimationFrame(frame)
      observed.forEach((el) => el.classList.remove('reveal-item', 'is-revealed'))
    }
  }, [location.pathname])

  return (
    <div className="scroll-progress no-print" aria-hidden="true">
      <span ref={progress} />
    </div>
  )
}
