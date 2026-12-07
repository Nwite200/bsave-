import type { ReactNode } from 'react'
import { ArrowUpRight, CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BrandLogo } from './BrandLogo'

interface Props {
  eyebrow: string
  title: ReactNode
  copy: string
  primary: { label: string; to: string }
  secondary?: { label: string; to: string }
  points?: string[]
  badge?: string
}

/** Compact first-screen brand hero used on inner public pages. */
export function PageHero({ eyebrow, title, copy, primary, secondary, points = [], badge }: Props) {
  return (
    <section className="relative overflow-hidden border-b bg-[#08281b] text-white">
      <div className="absolute inset-0 paper-grid opacity-[0.13]" aria-hidden="true" />
      <div className="louvre" aria-hidden="true" />
      <div className="absolute -left-24 top-0 h-72 w-72 rounded-full bg-emerald/25 blur-3xl" aria-hidden="true" />
      <div className="absolute -right-16 bottom-0 h-64 w-64 rounded-full bg-gold/[0.09] blur-3xl" aria-hidden="true" />
      <div className="shell relative grid items-center gap-10 py-12 lg:grid-cols-[1.05fr_.95fr] lg:py-16">
        <div data-reveal>
          {badge && <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold/25 bg-gold/[0.07] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-gold"><span className="h-1.5 w-1.5 rounded-full bg-gold" /> {badge}</div>}
          <div className="mb-4 flex items-center gap-3 text-[9px] font-bold uppercase tracking-[0.2em] text-gold"><span className="h-px w-7 bg-gold/60" /> {eyebrow}</div>
          <h1 className="display max-w-2xl text-[clamp(2.8rem,5vw,4.8rem)] leading-[0.92]">{title}</h1>
          <p className="mt-5 max-w-xl text-[12.5px] leading-6 text-white/50">{copy}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to={primary.to} className="btn-gold !py-2.5 !text-[10.5px]">{primary.label} <ArrowUpRight className="h-3.5 w-3.5" /></Link>
            {secondary && <Link to={secondary.to} className="btn-outline !border-white/15 !bg-white/5 !py-2.5 !text-[10.5px] !text-white hover:!bg-white/10">{secondary.label}</Link>}
          </div>
          {points.length > 0 && <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[8.5px] font-semibold uppercase tracking-[0.1em] text-white/45">{points.map((point) => <span key={point} className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-gold" /> {point}</span>)}</div>}
        </div>

        <div data-reveal="right" className="relative mx-auto hidden w-full max-w-[430px] items-center justify-center sm:flex">
          <div className="page-hero-orbit" aria-hidden="true" />
          <div className="page-hero-glow" aria-hidden="true" />
          <div className="page-hero-phone">
            <div className="page-hero-notch" />
            <div className="page-hero-screen">
              <div className="flex items-center justify-between"><BrandLogo to="/" size="sm" wordmark={false} /><span className="text-[6px] font-bold uppercase tracking-[0.12em] text-emerald">Live view</span></div>
              <p className="mt-3 text-[7px] uppercase tracking-[0.13em] text-muted">Outstanding balance</p>
              <p className="font-display text-[22px] leading-none tracking-[-0.04em] text-ink">₦380,583.34</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-line"><span className="block h-full w-[22%] rounded-full bg-gold" /></div>
              <div className="mt-2 flex justify-between text-[5px] text-muted"><span>22.1% repaid</span><span>Next · 09 Nov</span></div>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                <div className="rounded-lg border bg-white p-2"><p className="text-[5px] uppercase tracking-[0.08em] text-muted">Monthly</p><p className="mt-1 text-[9px] font-bold">₦54,250</p></div>
                <div className="rounded-lg border bg-white p-2"><p className="text-[5px] uppercase tracking-[0.08em] text-muted">Goal</p><p className="mt-1 text-[9px] font-bold">30%</p></div>
              </div>
              <div className="mt-2 rounded-lg border bg-white px-2 py-2">
                <div className="flex items-center justify-between"><span className="text-[5.5px] font-bold">Repayment pace</span><span className="text-[5px] font-bold text-emerald">On track</span></div>
                <div className="mt-2 flex h-5 items-end gap-1">{[26, 42, 34, 56, 45, 68, 58, 78].map((height, i) => <span key={i} className="flex-1 rounded-sm bg-emerald-soft" style={{ height: `${height}%` }} />)}</div>
              </div>
              <div className="mt-2 flex items-center gap-2 rounded-lg bg-ink px-2 py-2"><span className="grid h-4 w-4 place-items-center rounded-full bg-gold text-[6px] font-bold text-ink">S</span><div><p className="text-[5.5px] font-bold">Security deposit</p><p className="text-[4.5px] text-white/40">Held separately · refundable</p></div></div>
            </div>
          </div>
          <div className="page-hero-float"><span className="h-1.5 w-1.5 rounded-full bg-[#6ee7a8]" /><div><p>Payment confirmed</p><span>Posted to the ledger</span></div></div>
        </div>
      </div>
    </section>
  )
}
