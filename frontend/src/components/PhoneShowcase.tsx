import { useEffect, useRef } from 'react'
import { ArrowDown, ArrowUpRight, Bell, CheckCircle2, Home, Landmark, Target, TrendingUp, Wallet } from 'lucide-react'
import { LinkButton } from './UI'

const words = 'Your money should move at the speed of your life, not the speed of a banking hall.'.split(' ')

/**
 * Legend-inspired, restrained scroll motion: words illuminate as the section
 * crosses the viewport. Direct class toggles keep React out of the scroll path.
 */
function ScrollWords() {
  const ref = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      el.querySelectorAll('.scroll-word').forEach((word) => word.classList.add('is-lit'))
      return
    }

    let frame = 0
    const update = () => {
      frame = 0
      const rect = el.getBoundingClientRect()
      const height = window.innerHeight
      const progress = Math.min(1, Math.max(0, (height * 0.98 - rect.top) / (height * 0.56)))
      const nodes = el.querySelectorAll<HTMLElement>('.scroll-word')
      const active = Math.round(progress * nodes.length)
      nodes.forEach((node, index) => node.classList.toggle('is-lit', index < active))
    }
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', request)
    return () => {
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <p ref={ref} className="scroll-copy">
      {words.map((word, index) => (
        <span key={`${word}-${index}`}>
          <span className="scroll-word">{word}</span>{' '}
        </span>
      ))}
    </p>
  )
}

function usePhoneParallax() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return

    let frame = 0
    const update = () => {
      frame = 0
      const rect = el.getBoundingClientRect()
      const height = window.innerHeight
      const centre = rect.top + rect.height / 2
      const progress = Math.min(1, Math.max(-1, (height / 2 - centre) / height))
      const mobile = window.innerWidth < 768
      el.style.setProperty('--phone-y', `${progress * (mobile ? -16 : -44)}px`)
      el.style.setProperty('--phone-rot', `${progress * (mobile ? 1.2 : 3.4)}deg`)
      el.style.setProperty('--float-y', `${progress * (mobile ? 9 : 26)}px`)
      el.style.setProperty('--float-y-2', `${progress * (mobile ? -7 : -20)}px`)
    }
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', request)
    return () => {
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])
  return ref
}

export function PhoneShowcase() {
  const phone = usePhoneParallax()

  return (
    <section className="phone-showcase relative overflow-hidden border-y border-white/10 bg-ink py-20 text-white lg:py-28">
      <div className="absolute inset-0 paper-grid opacity-20" aria-hidden="true" />
      <div className="louvre" aria-hidden="true" />
      <div className="absolute -left-32 top-1/4 h-96 w-96 rounded-full bg-emerald/20 blur-3xl" aria-hidden="true" />
      <div className="absolute -right-20 bottom-0 h-80 w-80 rounded-full bg-gold/[0.08] blur-3xl" aria-hidden="true" />
      <div className="shell relative grid items-center gap-14 lg:grid-cols-[1.02fr_.98fr]">
        <div className="reveal-up">
          <div className="mb-5 flex items-center gap-3 text-[9px] font-bold uppercase tracking-[0.22em] text-gold">
            <span className="h-px w-8 bg-gold/60" /> Designed for the hand
          </div>
          <ScrollWords />
          <p className="mt-7 max-w-md text-[12px] leading-6 text-white/45">
            The Budget S Bank customer experience is mobile-first: applications, KYC, repayment schedules and savings goals in one quiet, legible surface. The Android app uses the same API and records.
          </p>
          <div className="mt-7 flex flex-wrap gap-2"><LinkButton to="/register" variant="gold">Open your account <ArrowUpRight className="h-3.5 w-3.5" /></LinkButton><LinkButton to="/calculator" variant="outline" className="!border-white/20 !bg-white/5 !text-white hover:!bg-white/10">Calculate first</LinkButton></div>
          <div className="mt-7 grid max-w-md grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
            {[['ONE', 'Backend'], ['TWO', 'Web + PWA'], ['THREE', 'Android']].map(([number, label]) => (
              <div key={number} className="bg-ink px-3 py-3.5">
                <p className="font-mono text-[8px] tracking-[0.16em] text-gold">{number}</p>
                <p className="mt-1 text-[10px] font-semibold text-white/65">{label}</p>
              </div>
            ))}
          </div>
          <div className="mt-7 flex items-center gap-2 text-[9px] uppercase tracking-[0.16em] text-white/35">
            <ArrowDown className="h-3 w-3" /> Scroll to move the device
          </div>
        </div>

        <div ref={phone} className="phone-stage relative mx-auto flex min-h-[520px] w-full max-w-[440px] items-center justify-center sm:min-h-[600px]">
          <div className="phone-orbit" aria-hidden="true" />
          <div className="phone-grid-fade" aria-hidden="true" />

          <div className="phone-frame">
            <div className="phone-notch" />
            <div className="phone-screen">
              <div className="phone-status"><span>9:41</span><span className="phone-signal">▮▮▮</span></div>
              <div className="phone-app-head">
                <div><p className="phone-eyebrow">Budget S Bank</p><p className="phone-greeting">Good morning, Adaeze</p></div>
                <span className="phone-avatar">A</span>
              </div>

              <div className="phone-balance">
                <p className="phone-label">Outstanding balance</p>
                <p className="phone-amount">₦380,583.<span>34</span></p>
                <div className="phone-progress"><span /></div>
                <div className="phone-balance-foot"><span>22.1% repaid</span><span>Next · 09 Nov</span></div>
              </div>

              <div className="phone-tiles">
                <div className="phone-tile"><Wallet className="h-3 w-3" /><p>Monthly</p><span>₦54,250</span></div>
                <div className="phone-tile"><Target className="h-3 w-3" /><p>Goal</p><span>30%</span></div>
              </div>

              <div className="phone-list">
                <div className="phone-row"><span className="phone-row-icon"><CheckCircle2 className="h-3 w-3" /></span><div><p>Repayment received</p><span>Receipt · RCP-1042</span></div><p className="phone-row-amount">+₦54,250</p></div>
                <div className="phone-row"><span className="phone-row-icon"><Landmark className="h-3 w-3" /></span><div><p>Security deposit</p><span>Held separately</span></div><span className="phone-pill">Held</span></div>
                <div className="phone-row"><span className="phone-row-icon"><TrendingUp className="h-3 w-3" /></span><div><p>Land at Ibeju-Lekki</p><span>₦1,500,000 planned</span></div><span className="phone-pill gold">30%</span></div>
              </div>

              <div className="phone-chart">
                <div className="phone-chart-head"><p>Repayment pace</p><span>On track</span></div>
                <div className="phone-bars">{[22, 38, 31, 54, 47, 62, 56, 74].map((height, index) => <span key={index} style={{ height: `${height}%` }} className={index === 7 ? 'is-current' : ''} />)}</div>
              </div>

              <div className="phone-nav"><Home className="h-3.5 w-3.5" /><ArrowUpRight className="h-3.5 w-3.5" /><Target className="h-3.5 w-3.5" /><Bell className="h-3.5 w-3.5" /><span className="phone-nav-dot" /><span className="phone-nav-dot" /></div>
            </div>
          </div>

          <div className="phone-float phone-float-a">
            <span className="float-dot" /><div><p>Payment confirmed</p><span>Posted to ledger</span></div>
          </div>
          <div className="phone-float phone-float-b">
            <div><p>Savings goal</p><span>30% funded · planning</span></div>
            <span className="phone-pill gold">30%</span>
          </div>
          <div className="phone-caption">Illustrative product interface · same API, same records</div>
        </div>
      </div>
    </section>
  )
}
