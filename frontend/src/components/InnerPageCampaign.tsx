import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'

interface Props {
  eyebrow: string
  title: string
  highlight: string
  copy: string
  primaryLabel: string
  primaryTo: string
  secondaryLabel?: string
  secondaryTo?: string
  cards: Array<{ label: string; value: string; note: string; gold?: boolean }>
}

/** Reusable editorial campaign band for inner public pages. */
export function InnerPageCampaign({ eyebrow, title, highlight, copy, primaryLabel, primaryTo, secondaryLabel, secondaryTo, cards }: Props) {
  return (
    <section data-reveal className="relative my-16 overflow-hidden rounded-[1.5rem] bg-ink px-5 py-9 text-white sm:px-8 lg:px-10 lg:py-11">
      <div className="absolute inset-0 paper-grid opacity-[0.12]" aria-hidden="true" />
      <div className="absolute -right-16 -top-24 h-72 w-72 rounded-full border border-gold/20" aria-hidden="true" />
      <div className="absolute -bottom-20 left-1/3 h-52 w-52 rounded-full bg-emerald/20 blur-3xl" aria-hidden="true" />
      <div className="relative grid items-center gap-9 lg:grid-cols-[1.1fr_.9fr]">
        <div>
          <div className="mb-4 flex items-center gap-3 text-[9px] font-bold uppercase tracking-[0.2em] text-gold"><span className="h-px w-7 bg-gold/60" /> {eyebrow}</div>
          <h2 className="max-w-xl text-[clamp(2rem,4vw,3.4rem)] font-extrabold leading-[0.94] tracking-[-0.05em]">{title} <span className="text-gold">{highlight}</span></h2>
          <p className="mt-4 max-w-lg text-[11.5px] leading-6 text-white/50">{copy}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to={primaryTo} className="btn-gold !py-2.5 !text-[10.5px]">{primaryLabel} <ArrowUpRight className="h-3.5 w-3.5" /></Link>
            {secondaryLabel && secondaryTo && <Link to={secondaryTo} className="btn-outline !border-white/15 !bg-white/5 !py-2.5 !text-[10.5px] !text-white hover:!bg-white/10">{secondaryLabel}</Link>}
          </div>
        </div>
        <div className="relative grid grid-cols-2 gap-2 sm:gap-3" data-reveal-stagger>
          {cards.map((card, index) => (
            <div key={card.label} className={`relative overflow-hidden rounded-xl border p-3.5 ${card.gold ? 'border-gold/40 bg-gold text-ink' : 'border-white/10 bg-white/[0.055] text-white'} ${index % 2 === 0 ? 'sm:translate-y-3' : ''}`}>
              <p className={`text-[7.5px] font-bold uppercase tracking-[0.14em] ${card.gold ? 'text-ink/55' : 'text-white/40'}`}>{card.label}</p>
              <p className={`mt-2 font-display text-[1.5rem] leading-none tracking-[-0.04em] ${card.gold ? 'text-ink' : 'text-white'}`}>{card.value}</p>
              <p className={`mt-2 text-[7.5px] uppercase tracking-[0.08em] ${card.gold ? 'text-ink/50' : 'text-white/35'}`}>{card.note}</p>
              <span className={`absolute -bottom-5 -right-1 font-display text-[70px] leading-none ${card.gold ? 'text-ink/[0.07]' : 'text-white/[0.04]'}`}>₦</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
