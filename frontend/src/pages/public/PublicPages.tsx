import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight, ArrowUpRight, BriefcaseBusiness, Building2,
  Check, CheckCircle2, ChevronDown, ClipboardCheck, FileText, GraduationCap, Home, Landmark,
  Mail, MapPin, Phone, ShieldCheck, Sparkles, Target, UserCheck, Wallet,
} from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { money, percent } from '../../lib/format'
import type { LoanProduct, Quote } from '../../types'
import { usePublicConfig } from '../../hooks/usePublicConfig'
import { Badge, Callout, Field, LinkButton, SectionHeading, Spinner } from '../../components/UI'
import { LoanCalculatorCard, useQuote } from '../../components/LoanCalculatorCard'
import { useAuth } from '../../context/AuthContext'
import { InnerPageCampaign } from '../../components/InnerPageCampaign'
import { PageHero } from '../../components/PageHero'
import { useToast } from '../../context/ToastContext'

export function AboutPage() {
  const { data: config } = usePublicConfig()
  return (
    <div data-reveal className="shell py-14 lg:py-20">
      <div className="grid gap-12 lg:grid-cols-[1.15fr_.85fr]">
        <div>
          <p className="eyebrow">About Budget S Bank</p>
          <h1 className="display mt-4 text-[clamp(3rem,5vw,4.6rem)] leading-[0.94]">A calmer way to<br /><span className="italic text-emerald">handle money.</span></h1>
          <p className="mt-6 max-w-xl text-[14px] leading-7 text-muted">Budget S Bank is being built as a Nigerian financial technology platform for borrowing, planning and long-term financial organisation. The ambition is simple: make the full cost of a decision legible before anyone commits to it.</p>
          <p className="mt-4 max-w-xl text-[14px] leading-7 text-muted">Phase 1 is a production-quality operating foundation — customer accounts, KYC workflows, loan applications, approval controls, repayment schedules, ledger accounting and reporting. It runs in simulation mode while the business completes the regulatory and partnership work required for live lending.</p>
        </div>
        <div className="surface relative overflow-hidden p-6">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-soft" />
          <p className="relative text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Operating principles</p>
          <div className="relative mt-5 space-y-5">
            {[
              ['Clarity over urgency', 'No countdowns, no guaranteed approval language, no hidden charges.'],
              ['Human control', 'AI can prepare. A responsible human approves and releases.'],
              ['Records that hold', 'Immutable ledger entries, reversals rather than deletion, full audit trails.'],
              ['Regulation before revenue', 'Live disbursement stays off until the compliance gate is satisfied.'],
            ].map(([title, copy]) => (
              <div key={title} className="flex gap-3"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald" /><div><p className="text-[12px] font-bold">{title}</p><p className="mt-1 text-[11px] leading-5 text-muted">{copy}</p></div></div>
            ))}
          </div>
        </div>
      </div>


      <div className="mt-16 grid items-center gap-8 lg:grid-cols-[.82fr_1.18fr]">
        <div data-reveal="left" className="relative overflow-hidden rounded-[1.5rem] bg-emerald-deep">
          <img src="/brand/lifestyle-phone.jpg" alt="A customer using the Budget S Bank mobile experience" className="h-[520px] w-full object-cover object-[center_18%] sm:h-[560px]" loading="lazy" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-transparent p-5">
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-gold">Designed for the hand</p>
            <p className="mt-1 text-[13px] font-semibold text-white">Applications, KYC, repayments and goals in one quiet surface.</p>
          </div>
        </div>
        <div data-reveal="right">
          <p className="eyebrow">The product in your hand</p>
          <h2 className="display mt-4 text-[2.4rem] leading-[0.98] sm:text-[3rem]">Quiet on the surface.<br /><span className="italic text-emerald">Accountable</span> underneath.</h2>
          <p className="mt-4 max-w-lg text-[12.5px] leading-6 text-muted">The customer experience is mobile-first by design. A clear dashboard, a visible repayment schedule, a private identity vault and a savings planner — all backed by the same secure API and audit trail as the staff command centre.</p>
          <div className="mt-6 grid max-w-md grid-cols-2 gap-2">
            {[['One API', 'Web, PWA, Android'], ['Same records', 'No duplicate data'], ['Private KYC', 'Restricted access'], ['Ledger-backed', 'Every posting']].map(([title, copy]) => <div key={title} className="rounded-lg border bg-paper p-3"><p className="text-[10px] font-bold">{title}</p><p className="mt-1 text-[8.5px] uppercase tracking-[0.08em] text-muted">{copy}</p></div>)}
          </div>
          <div className="mt-6 flex flex-wrap gap-2"><LinkButton to="/register" variant="dark">Open your account</LinkButton><LinkButton to="/loans/personal" variant="outline">Explore personal loans</LinkButton></div>
        </div>
      </div>
      <div id="regulation" className="mt-20 scroll-mt-28 rounded-[1.35rem] border bg-paper p-6 sm:p-9">
        <div className="grid gap-8 lg:grid-cols-[.8fr_1.2fr]">
          <div><Badge tone="gold" dot>Regulatory position</Badge><h2 className="display mt-4 text-[2rem] leading-none">What we are.<br />What we are not.</h2></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald/15 bg-emerald-soft/40 p-4"><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald">Budget S Bank is</p><ul className="mt-3 space-y-2 text-[11px] leading-5 text-muted"><li>A technology and application platform</li><li>A planning tool for savings goals</li><li>A controlled simulation environment in Phase 1</li></ul></div>
            <div className="rounded-xl border border-danger/15 bg-danger/[0.03] p-4"><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-danger">Budget S Bank is not</p><ul className="mt-3 space-y-2 text-[11px] leading-5 text-muted"><li>A licensed bank or microfinance bank</li><li>A deposit-taking institution</li><li>Currently authorised to disburse live loans</li></ul></div>
          </div>
        </div>
        <Callout tone="warning" title={`Current status: ${config?.regulatory.status ?? "unapproved"}`}>
          Live lending is disabled. The platform cannot bypass this through an ordinary administrator setting; activation requires an out-of-band compliance gate key and evidence of the required authorisation. See the regulatory launch checklist in the project documentation.
        </Callout>
      </div>

      <InnerPageCampaign
        eyebrow="The operating idea"
        title="Built for trust."
        highlight="Not for theatre."
        copy="Every screen is designed around a simple promise: show the real cost, protect the customer's identity, and keep a human accountable for the decision."
        primaryLabel="Explore the products"
        primaryTo="/loans/personal"
        secondaryLabel="Read the FAQ"
        secondaryTo="/faq"
        cards={[{ label: 'Records', value: 'Audited', note: 'Actor + IP' }, { label: 'Books', value: 'Balanced', note: 'Double entry' }, { label: 'Decisions', value: 'Human', note: 'Maker-checker' }, { label: 'Live lending', value: 'Off', note: 'Until authorised' }]}
      />
    </div>
  )
}

export function LoanProductPage({ category }: { category: 'personal' | 'business' }) {
  const { data: products, isLoading } = useQuery({
    queryKey: ['public-products', category],
    queryFn: async () => (await api.get('/public/products')).data.data as LoanProduct[],
  })
  const filtered = products?.filter((product) => product.category === category) ?? []
  const isBusiness = category === 'business'

  return (
    <>
      <section className="border-b bg-paper">
        <div className="shell grid gap-10 py-14 lg:grid-cols-[1.05fr_.95fr] lg:py-20">
          <div>
            <Badge tone={isBusiness ? 'gold' : 'green'} dot>{isBusiness ? 'Business financing' : 'Personal financing'}</Badge>
            <h1 className="display mt-5 text-[clamp(3rem,6vw,5rem)] leading-[0.92]">
              {isBusiness ? <>Capital that<br /><span className="italic text-emerald">keeps up.</span></> : <>Money for the<br /><span className="italic text-emerald">real world.</span></>}
            </h1>
            <p className="mt-5 max-w-xl text-[14px] leading-7 text-muted">
              {isBusiness ? 'Working capital for inventory, equipment, expansion and the everyday costs of running a business. Transparent add-on pricing and a schedule that matches your cash flow.' : 'School fees, rent, medical costs, relocation or a fresh start. Structured repayments, clear total cost, and no pressure tactics.'}
            </p>
            <div className="mt-7 grid max-w-lg grid-cols-2 gap-3">
              {[
                [isBusiness ? 'Up to ₦5,000,000' : 'Up to ₦2,000,000', 'Configurable product limits'],
                [isBusiness ? '6–18 months' : '1–24 months', 'Choose a realistic duration'],
                ['6% monthly', 'Simple interest on principal'],
                ['Refundable 10%', 'Security deposit held separately'],
              ].map(([title, copy]) => <div key={title} className="rounded-lg border bg-cream/50 p-3"><p className="text-[11px] font-bold">{title}</p><p className="mt-1 text-[9px] text-muted">{copy}</p></div>)}
            </div>
            <div className="mt-8 flex flex-wrap gap-3"><LinkButton to="/register" variant="dark">Start application</LinkButton><LinkButton to="/calculator" variant="outline">Calculate cost</LinkButton></div>
          </div>
          {isBusiness ? (
            <div className="business-ad">
              <img src="/brand/business-loans-lifestyle.jpg" alt="Business owners using digital financial tools" />
              <div className="business-ad-scrim" aria-hidden="true" />
              <div className="business-ad-copy">
                <div className="business-ad-eyebrow"><span /> Business financing</div>
                <h2>One partner.<br /><span>More possibilities.</span></h2>
                <p>Working capital for inventory, equipment and expansion — with a clear repayment schedule and a guarantor workflow where required.</p>
                <div className="business-ad-chips"><span>₦250k–₦5m</span><span>6–18 months</span><span>Guarantor ready</span></div>
              </div>
              <div className="business-ad-quote">
                <div><p>Business Boost example</p><span>₦500,000 · 9 months</span></div>
                <p className="business-ad-amount">₦90,416.67<span>/mo</span></p>
                <div className="business-ad-foot"><span>Total repayment ₦813,750</span><span>Deposit ₦50,000</span></div>
              </div>
              <p className="business-ad-note">Illustrative only · approval not guaranteed</p>
            </div>
          ) : (
            <div className="personal-ad">
              <div className="personal-ad-organic" aria-hidden="true" />
              <div className="personal-ad-copy">
                <div className="personal-ad-brand"><span className="personal-ad-mark">S</span><span>Budget S Bank</span><span className="personal-ad-dot" /> <span className="personal-ad-tag">Clear personal finance</span></div>
                <h2>Don’t wait<br />for the <span>fine print.</span></h2>
                <p className="personal-ad-sub">See the full cost, schedule and refundable deposit before you apply.</p>
                <div className="personal-ad-mini"><span>Interest shown upfront</span><span>No hidden charges</span></div>
              </div>
              <div className="personal-ad-portrait">
                <img src="/brand/lifestyle-phone.jpg" alt="A customer using the Budget S Bank mobile experience" />
                <div className="personal-ad-fade" />
              </div>
              <div className="personal-ad-quote">
                <div className="personal-ad-quote-top"><span>6-month example</span><Badge tone="green">6% / month</Badge></div>
                <div className="personal-ad-quote-main"><span>₦100,000</span><span className="personal-ad-arrow">→</span><span>₦23,916.67<span>/mo</span></span></div>
                <div className="personal-ad-quote-foot"><span>Total repayment ₦143,500</span><span>Deposit ₦10,000</span></div>
              </div>
              <div className="personal-ad-badges"><span>No hidden fees</span><span>Refundable deposit</span><span>Human review</span></div>
            </div>
          )}
        </div>
      </section>

      <div className="shell py-16">
        <SectionHeading eyebrow="Available products" title={<>Choose the shape<br />of your <span className="italic text-emerald">repayment.</span></>} copy="Product pricing is captured with every application. Later product changes never alter an approved loan's historical terms." />
        {isLoading ? <div className="mt-8 flex items-center gap-2 text-[12px] text-muted"><Spinner /> Loading products…</div> : (
          <div data-reveal-stagger className="mt-8 grid gap-4 md:grid-cols-2">
            {filtered.map((product) => (
              <article key={product.id} className="surface p-6">
                <div className="flex items-start justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[0.14em] text-emerald">{product.category} · {product.min_duration_months}–{product.max_duration_months} months</p><h3 className="mt-2 text-[18px] font-bold">{product.name}</h3></div><span className="rounded-full bg-cream px-2.5 py-1 text-[9px] font-bold text-muted">{percent(Number(product.monthly_interest_rate) * 100)} / mo</span></div>
                <p className="mt-2 text-[11.5px] leading-6 text-muted">{product.description}</p>
                <div className="mt-5 grid grid-cols-2 gap-2 text-[10.5px]"><div className="rounded-lg bg-cream px-3 py-2"><span className="text-muted">Amount</span><p className="mt-0.5 font-bold">{money(product.min_amount)} – {money(product.max_amount)}</p></div><div className="rounded-lg bg-cream px-3 py-2"><span className="text-muted">Guarantor</span><p className="mt-0.5 font-bold">{product.requires_guarantor ? 'Required' : 'Not required'}</p></div></div>
                <div className="mt-5 flex items-center justify-between border-t pt-4"><span className="text-[10px] text-muted">Total cost shown before you apply</span><Link to="/register" className="text-[10.5px] font-bold text-emerald">Apply <ArrowUpRight className="inline h-3 w-3" /></Link></div>
              </article>
            ))}
          </div>
        )}

        <div className="mt-16 grid gap-8 lg:grid-cols-2">
          <div className="surface p-6 sm:p-8">
            <p className="eyebrow">What you will need</p>
            <h3 className="display mt-3 text-[2rem] leading-none">Ready before you start.</h3>
            <div className="mt-6 space-y-3">
              {['Valid government-issued ID', 'Proof of residential address', 'A clear selfie for liveness', 'Verifiable phone number and email', 'Income or business information', ...(isBusiness ? ['Business registration details where available', 'Guarantor details for guarantor-backed products'] : [])].map((item) => (
                <div key={item} className="flex items-center gap-2.5 text-[11.5px]"><span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-soft text-emerald"><Check className="h-3 w-3" /></span>{item}</div>
              ))}
            </div>
          </div>
          <div className="surface p-6 sm:p-8">
            <p className="eyebrow">Eligibility</p>
            <h3 className="display mt-3 text-[2rem] leading-none">The basics.</h3>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[['18+', 'Age'], ['NGN', 'Nigerian bank account'], ['Verified', 'Phone and KYC'], ['Affordable', 'Capacity to repay']].map(([value, label]) => <div key={label} className="rounded-lg bg-cream p-4"><p className="text-[15px] font-bold">{value}</p><p className="mt-1 text-[9px] uppercase tracking-[0.1em] text-muted">{label}</p></div>)}
            </div>
            <Callout tone="warning">Approval is never guaranteed. Applications are assessed on affordability, documentation and responsible lending criteria.</Callout>
          </div>
        </div>
        <section className="mt-16">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div><p className="eyebrow">Model the repayment</p><h2 className="display mt-3 text-[2.2rem] leading-none">See the full cost first.</h2></div>
              <p className="max-w-sm text-[11px] leading-5 text-muted">The same decimal-safe engine used by every application. The security deposit is shown separately because it is refundable.</p>
            </div>
            <LoanCalculatorCard products={filtered} initialAmount={isBusiness ? 500000 : 100000} initialMonths={isBusiness ? 9 : 6} title={isBusiness ? 'Business loan studio' : 'Personal loan studio'} />
          </section>

        <InnerPageCampaign
          eyebrow="Built for the real world"
          title="Clear cost."
          highlight="Human decision."
          copy="Every application carries the full repayment schedule, the refundable deposit and the approval trail. No hidden charges and no automated approval theatre."
          primaryLabel="Start an application"
          primaryTo="/register"
          secondaryLabel="Read eligibility"
          secondaryTo="/eligibility"
          cards={[{ label: 'Monthly interest', value: '6%', note: 'Simple interest' }, { label: 'Refundable deposit', value: '10%', note: 'Held separately' }, { label: 'Decision', value: 'Human', note: 'Maker-checker' }, { label: 'Live lending', value: 'Off', note: 'Simulation mode' }]}
        />
      </div>
    </>
  )
}

export function CalculatorPage() {
  const { data: products } = useQuery({ queryKey: ['public-products'], queryFn: async () => (await api.get('/public/products')).data.data as LoanProduct[] })
  const [amount, setAmount] = useState(100000)
  const [months, setMonths] = useState(6)
  const [productId, setProductId] = useState<number | undefined>()
  const { data: quote, isFetching } = useQuote(amount, months, productId)
  const selected = products?.find((product) => product.id === productId) ?? products?.[0]

  useEffect(() => {
    if (products && !productId && products[0]) setProductId(products[0].id)
  }, [products, productId])

  return (
    <div className="shell py-12 lg:py-16">
      <div className="mb-6 overflow-hidden rounded-[1.5rem]">
        <PageHero
          eyebrow="Loan calculator"
          title={<>See the whole number.<br /><span className="italic text-gold">Then decide.</span></>}
          copy="The same backend pricing engine that powers applications and administrative quotes. Decimal-safe, schedule-aware and transparent."
          primary={{ label: 'Start an application', to: '/register' }}
          secondary={{ label: 'Personal loans', to: '/loans/personal' }}
          points={['No account required', 'Full schedule', 'Refundable deposit shown']}
          badge="No account required"
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[.85fr_1.15fr]">
        <div className="surface p-5 sm:p-6">
          <Field label="Loan product">
            <select className="input" value={productId ?? ''} onChange={(event) => setProductId(Number(event.target.value))}>
              {products?.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.category}</option>)}
            </select>
          </Field>
          <div className="mt-5">
            <div className="mb-2 flex items-end justify-between"><label className="label !mb-0">Principal</label><span className="font-display text-[1.6rem]">{money(amount)}</span></div>
            <input type="range" min={Number(selected?.min_amount ?? 10000)} max={Number(selected?.max_amount ?? 5000000)} step={10000} value={amount} onChange={(event) => setAmount(Number(event.target.value))} className="w-full" aria-label="Loan principal slider" aria-valuetext={`${amount} naira`} />
            <input type="number" className="input mt-3" value={amount} aria-label="Loan principal in naira" onChange={(event) => setAmount(Number(event.target.value))} />
          </div>
          <div className="mt-5">
            <div className="mb-2 flex items-end justify-between"><label className="label !mb-0">Duration</label><span className="text-[13px] font-bold">{months} months</span></div>
            <input type="range" min={selected?.min_duration_months ?? 1} max={selected?.max_duration_months ?? 24} value={months} onChange={(event) => setMonths(Number(event.target.value))} className="w-full" aria-label="Loan duration in months" aria-valuetext={`${months} months`} />
          </div>
          <Callout tone="info" title="How to read this">
            Monthly instalments cover principal, interest, insurance and the prorated annual charge. The refundable security deposit is shown separately and is not interest.
          </Callout>
          <LinkButton to="/register" variant="dark" className="mt-5 w-full">Apply with these figures</LinkButton>
        </div>

        <div className="space-y-4">
          <div className="surface overflow-hidden">
            <div className="flex items-center justify-between border-b bg-ink px-5 py-4 text-white"><p className="text-[11px] font-bold uppercase tracking-[0.14em]">Cost breakdown</p>{isFetching && <Spinner className="text-gold" />}</div>
            {quote ? (
              <div className="p-5 sm:p-6">
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ['Interest', quote.interest_amount], ['Insurance', quote.insurance_amount], ['Annual charge', quote.annual_charge_amount], ['Total cost', quote.total_cost],
                  ].map(([label, value]) => <div key={label} className="rounded-lg border bg-cream/50 p-3.5"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p><p className="mt-1.5 text-[16px] font-bold">{money(value)}</p></div>)}
                </div>
                <div className="mt-4 rounded-xl bg-emerald-deep p-5 text-white">
                  <div className="flex items-end justify-between"><div><p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/50">Monthly repayment</p><p className="display mt-1 text-[2.2rem] leading-none">{money(quote.monthly_instalment)}</p></div><div className="text-right"><p className="text-[9px] uppercase tracking-[0.1em] text-white/40">Final instalment</p><p className="mt-1 text-[13px] font-bold text-gold">{money(quote.final_instalment)}</p></div></div>
                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-[10.5px]"><div><p className="text-white/40">Total repayment</p><p className="mt-1 font-bold">{money(quote.total_repayment)}</p></div><div><p className="text-white/40">Refundable deposit</p><p className="mt-1 font-bold text-gold">{money(quote.security_deposit_amount)}</p></div></div>
                </div>
                <p className="mt-3 text-[9.5px] leading-4 text-muted">{quote.disclosure}</p>
              </div>
            ) : <div className="p-6"><div className="skeleton h-48" /></div>}
          </div>

          {quote && <ScheduleTable quote={quote} />}
      <InnerPageCampaign
        eyebrow="A calculator with receipts"
        title="See the whole number."
        highlight="Then decide."
        copy="The illustration, application and administrative quote all call the same decimal-safe engine. The deposit is shown separately because it is refundable, not income."
        primaryLabel="Open an account"
        primaryTo="/register"
        secondaryLabel="Talk to support"
        secondaryTo="/contact"
        cards={[{ label: 'Interest', value: '₦36k', note: 'On ₦100k / 6 months' }, { label: 'Insurance', value: '₦5k', note: 'One-off' }, { label: 'Annual charge', value: '₦2.5k', note: 'Prorated' }, { label: 'Total repayment', value: '₦143.5k', note: 'Illustrative' }]}
      />
        </div>
      </div>
    </div>
  )
}

function ScheduleTable({ quote }: { quote: Quote }) {
  return (
    <div className="surface overflow-hidden">
      <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Repayment schedule</p><span className="text-[9.5px] text-muted">{quote.schedule.length} instalments</span></div>
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead><tr><th>#</th><th>Due date</th><th>Principal</th><th>Interest</th><th>Insurance</th><th>Annual</th><th>Total</th></tr></thead>
          <tbody>{quote.schedule.map((row) => <tr key={row.installment_no}><td className="text-muted">{row.installment_no}</td><td>{new Date(row.due_date).toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' })}</td><td>{money(row.principal_due)}</td><td>{money(row.interest_due)}</td><td>{money(row.insurance_due)}</td><td>{money(row.annual_charge_due)}</td><td className="font-bold">{money(row.total_due)}</td></tr>)}</tbody>
          <tfoot><tr className="bg-cream/60"><td colSpan={2} className="px-4 py-3 text-[10px] font-bold uppercase tracking-[0.1em]">Totals</td><td className="px-4 py-3 font-bold">{money(quote.principal)}</td><td className="px-4 py-3 font-bold">{money(quote.interest_amount)}</td><td className="px-4 py-3 font-bold">{money(quote.insurance_amount)}</td><td className="px-4 py-3 font-bold">{money(quote.annual_charge_amount)}</td><td className="px-4 py-3 font-bold">{money(quote.total_repayment)}</td></tr></tfoot>
        </table>
      </div>
    </div>
  )
}

export function HowItWorksPage() {
  return (
    <div className="shell py-14 lg:py-20">
      <div className="overflow-hidden rounded-[1.5rem]">
        <PageHero
          eyebrow="How it works"
          title={<>Every step,<br /><span className="italic text-gold">accounted for.</span></>}
          copy="A loan is a sequence of decisions, not a single button. See exactly what Budget S Bank does with each one — from the calculation to the controlled release."
          primary={{ label: 'Start an application', to: '/register' }}
          secondary={{ label: 'Open calculator', to: '/calculator' }}
          points={['Full cost first', 'Private KYC', 'Independent review', 'Regulatory gate']}
        />
      </div>
<div data-reveal-stagger className="mt-12 grid gap-4 lg:grid-cols-2">
        {[
          { n: '01', icon: Wallet, title: 'Model the decision', copy: 'Use the public calculator or product studio. You see principal, interest, insurance, annual charge, total repayment and the refundable deposit before creating an account.', detail: 'Same backend engine as staff quoting' },
          { n: '02', icon: UserCheck, title: 'Build your profile', copy: 'Register, verify your phone and email, add your address, employment or business details, then submit identity documents through the private KYC process.', detail: 'Data-minimised and access-controlled' },
          { n: '03', icon: ClipboardCheck, title: 'Submit an application', copy: 'Choose a product, amount, duration and purpose. The pricing configuration is snapshotted with your application so future product changes cannot rewrite your terms.', detail: 'Immutable pricing snapshot' },
          { n: '04', icon: ShieldCheck, title: 'Independent review', copy: 'A credit officer assesses affordability and documentation. The officer assigned to the file cannot also approve it. Decisions and notes are audit logged.', detail: 'Maker-checker approval' },
          { n: '05', icon: FileText, title: 'Accept the agreement', copy: 'If approved, review the full schedule and accept the agreement in your portal. Acceptance creates the loan record and security deposit obligation.', detail: 'Informed acceptance' },
          { n: '06', icon: Landmark, title: 'Controlled activation', copy: 'In future live mode, an independent disbursement officer releases funds through an authorised provider and posts the double-entry ledger transaction. Live release is currently disabled.', detail: 'Regulatory gate enforced' },
        ].map((step) => (
          <article key={step.n} className="surface relative overflow-hidden p-6">
            <div className="flex items-start justify-between"><span className="font-display text-[2.4rem] leading-none text-gold">{step.n}</span><step.icon className="h-5 w-5 text-emerald" /></div>
            <h3 className="mt-6 text-[16px] font-bold">{step.title}</h3>
            <p className="mt-2 text-[12px] leading-6 text-muted">{step.copy}</p>
            <p className="mt-4 inline-flex rounded-full bg-cream px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.1em] text-muted">{step.detail}</p>
          </article>
        ))}
      </div>
      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-paper p-6">
        <div><p className="text-[14px] font-bold">Ready to see your numbers?</p><p className="mt-1 text-[11px] text-muted">No credit check to use the calculator.</p></div>
        <LinkButton to="/calculator" variant="dark">Open calculator</LinkButton>
      </div>
      <InnerPageCampaign
        eyebrow="A process you can audit"
        title="Four moves."
        highlight="No mystery."
        copy="From the first calculation to the signed agreement, every step has an owner, a status and a record. Sensitive actions cannot be approved by the same person who prepared them."
        primaryLabel="Check eligibility"
        primaryTo="/eligibility"
        secondaryLabel="Calculate first"
        secondaryTo="/calculator"
        cards={[{ label: 'Step 01', value: 'Model', note: 'Full cost' }, { label: 'Step 02', value: 'Verify', note: 'Private KYC' }, { label: 'Step 03', value: 'Review', note: 'Independent' }, { label: 'Step 04', value: 'Accept', note: 'Clear terms' }]}
      />
    </div>
  )
}

export function EligibilityPage() {
  return (
    <div className="shell py-14 lg:py-20">
      <div className="grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
        <div><p className="eyebrow">Eligibility</p><h1 className="display mt-4 text-[clamp(3rem,5vw,4.5rem)] leading-[0.94]">Who can<br /><span className="italic text-emerald">apply.</span></h1><p className="mt-5 max-w-lg text-[13px] leading-7 text-muted">Budget S Bank lends responsibly. Meeting the basic requirements does not guarantee approval; affordability and verification still matter.</p><div className="mt-7 space-y-3">{[['Age 18 or above', true], ['Nigerian resident', true], ['Valid phone and email', true], ['Government ID and proof of address', true], ['Verifiable income or business activity', true], ['A bank account in your name', true]].map(([item, ok]) => <div key={item as string} className="flex items-center gap-2.5 rounded-lg border bg-paper px-4 py-3 text-[11.5px] font-semibold"><CheckCircle2 className="h-4 w-4 text-emerald" /> {item as string}{ok ? '' : ''}</div>)}</div></div>
        <div className="space-y-4">
          <div className="surface p-6"><p className="eyebrow">Personal loans</p><h3 className="mt-2 text-[17px] font-bold">What strengthens an application</h3><ul className="mt-4 space-y-2.5 text-[11.5px] leading-5 text-muted">{['Stable, verifiable income', 'Complete KYC with clear documents', 'A realistic loan amount relative to income', 'No unresolved failed repayments', 'A guarantor where the product requires one'].map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" />{x}</li>)}</ul></div>
          <div className="surface p-6"><p className="eyebrow">Business loans</p><h3 className="mt-2 text-[17px] font-bold">Additional context</h3><ul className="mt-4 space-y-2.5 text-[11.5px] leading-5 text-muted">{['Business name and registration where available', 'Sector and operating history', 'Monthly revenue and business address', 'A guarantor for guarantor-backed products', 'Clear use of funds'].map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" />{x}</li>)}</ul></div>
          <Callout tone="warning" title="Responsible borrowing">Only borrow what you can repay comfortably. If your circumstances change, contact support early. We prefer a workable plan to a punitive one.</Callout>
        </div>
      </div>
      <InnerPageCampaign
        eyebrow="Borrow responsibly"
        title="Meet the basics."
        highlight="Keep the plan real."
        copy="Eligibility is not a promise of approval. Affordability, documentation and identity verification still determine the outcome. Only borrow what the repayment schedule can absorb."
        primaryLabel="Run the numbers"
        primaryTo="/calculator"
        secondaryLabel="Prepare your documents"
        secondaryTo="/how-it-works"
        cards={[{ label: 'Age', value: '18+', note: 'Nigerian resident' }, { label: 'Identity', value: 'KYC', note: 'Private review' }, { label: 'Income', value: 'Proof', note: 'Verifiable' }, { label: 'Deposit', value: '10%', note: 'Refundable' }]}
      />
    </div>
  )
}

export function SavingsPage() {
  const { user } = useAuth()
  return (
    <>
      <section className="border-b bg-paper">
        <div className="shell grid gap-10 py-14 lg:grid-cols-[1.05fr_.95fr] lg:py-20">
          <div>
            <Badge tone="gold" dot>New · Planning module</Badge>
            <h1 className="display mt-5 text-[clamp(3rem,6vw,5rem)] leading-[0.92]">Give your<br />future a <span className="italic text-emerald">target.</span></h1>
            <p className="mt-5 max-w-xl text-[14px] leading-7 text-muted">Budget S Bank Savings & Goals helps you plan property, rent, education, business expansion and the moments that matter — with a contribution rhythm and a progress view.</p>
            <div className="mt-7 flex flex-wrap gap-3"><LinkButton to={user ? '/portal/savings' : '/register'} variant="dark">{user ? 'Open my goals' : 'Create a free account'} <ArrowUpRight className="h-4 w-4" /></LinkButton><LinkButton to="/calculator" variant="outline">See loan costs</LinkButton></div>
            <Callout tone="warning" title="A planner, not a deposit account">
              Phase 1 does not collect, hold or invest savings. Contributions are recorded as plans so you can track intent. Any future collection feature activates only under an authorised legal structure.
            </Callout>
          </div>
          <div className="savings-ad">
            <div className="savings-ad-organic" aria-hidden="true" />
            <div className="savings-ad-copy">
              <div className="savings-ad-brand"><span className="savings-ad-mark">S</span> Budget S Bank <span className="savings-ad-dot" /> Savings & Goals</div>
              <h2>Plan it.<br /><span>Then live it.</span></h2>
              <p>Property, rent, education or a business reserve — with a contribution rhythm and a progress view.</p>
              <div className="savings-ad-chips"><span>Daily</span><span>Weekly</span><span>Monthly</span><span className="planner">Planner only</span></div>
            </div>
            <div className="savings-ad-photo"><img src="/brand/savings-goals-lifestyle.jpg" alt="A customer planning financial goals from their phone" /><div className="savings-ad-fade" /></div>
            <div className="savings-goal-card">
              <div className="savings-goal-top"><div><p>Land at Ibeju-Lekki</p><span>Property goal · 18 months</span></div><Target className="h-4 w-4 text-emerald" /></div>
              <p className="savings-goal-amount">₦5,000,000</p>
              <div className="savings-goal-bar"><span /></div>
              <div className="savings-goal-foot"><span>30% planned</span><span>₦1,500,000</span></div>
              <div className="savings-goal-rows"><div><span>Agency</span><b>₦150k</b></div><div><span>Legal</span><b>₦200k</b></div><div><span>Survey</span><b>₦150k</b></div></div>
            </div>
            <p className="savings-ad-note">No funds are collected in this module</p>
          </div>
        </div>
      </section>
      <div className="shell py-16">
        <SectionHeading eyebrow="What you can plan" title={<>Goals with <span className="italic text-emerald">texture.</span></>} copy="Every category can hold its own target date, contribution frequency and supporting context." />
        <div data-reveal-stagger className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[[Home, 'Property'], [Landmark, 'Land'], [Building2, 'House'], [GraduationCap, 'Education'], [BriefcaseBusiness, 'Business'], [Wallet, 'Emergency'], [Target, 'Personal'], [Sparkles, 'Custom']].map(([Icon, label]) => <div key={label as string} className="surface flex items-center gap-3 p-4"><span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-soft text-emerald"><Icon className="h-4 w-4" /></span><p className="text-[11px] font-bold">{label as string}</p></div>)}
        </div>
        <div className="mt-14 grid gap-6 lg:grid-cols-3">
          {[['Multiple goals', 'Keep a property fund, rent plan and emergency reserve side by side.'], ['Smart contribution view', 'See suggested daily, weekly or monthly amounts based on what is left and when you need it.'], ['Downloadable summary', 'Export a planning summary for your records or a family conversation.']].map(([title, copy]) => <div key={title} className="surface p-6"><CheckCircle2 className="h-5 w-5 text-emerald" /><p className="mt-4 text-[14px] font-bold">{title}</p><p className="mt-2 text-[11.5px] leading-6 text-muted">{copy}</p></div>)}
        </div>
        <InnerPageCampaign
          eyebrow="Budget S Bank Savings & Goals"
          title="A target is better"
          highlight="with a rhythm."
          copy="Plan property, rent, school fees or a business reserve without pretending it is a bank deposit. The planner tracks intent; it does not collect, hold or invest money."
          primaryLabel="Create an account"
          primaryTo="/register"
          secondaryLabel="Back to calculator"
          secondaryTo="/calculator"
          cards={[{ label: 'Property target', value: '₦5m', note: 'Illustrative' }, { label: 'Monthly plan', value: '₦250k', note: 'Suggested' }, { label: 'Progress', value: '30%', note: 'Planned' }, { label: 'Funds held', value: '₦0', note: 'Planner only' }]}
        />
      </div>
    </>
  )
}

export function FaqPage() {
  const { data } = useQuery({ queryKey: ['public-faqs'], queryFn: async () => (await api.get('/public/faqs')).data.data as Array<{ category: string; question: string; answer: string }> })
  const categories = [...new Set(data?.map((faq) => faq.category) ?? [])]
  const [category, setCategory] = useState('All')
  const [open, setOpen] = useState(0)
  const faqs = data?.filter((faq) => category === 'All' || faq.category === category) ?? []

  return (
    <div className="shell py-14 lg:py-20">
      <div className="overflow-hidden rounded-[1.5rem]">
        <PageHero
          eyebrow="Frequently asked"
          title={<>The answers<br /><span className="italic text-gold">that matter.</span></>}
          copy="Clear language, no asterisks. If something is still unclear, a human is one message away."
          primary={{ label: 'Contact support', to: '/contact' }}
          secondary={{ label: 'Read eligibility', to: '/eligibility' }}
          points={['No hidden fees', 'Refundable deposit', 'Human decisions']}
        />
      </div>
      <div className="mt-8 flex flex-wrap gap-2">{['All', ...categories].map((item) => <button key={item} onClick={() => { setCategory(item); setOpen(0) }} className={`rounded-full border px-3.5 py-2 text-[10.5px] font-bold transition ${category === item ? 'border-emerald bg-emerald text-white' : 'bg-paper text-muted hover:border-emerald/30'}`}>{item}</button>)}</div>
      <div className="mt-6 divide-y border-y bg-paper px-5 sm:px-7">
        {faqs.map((faq, index) => <div key={faq.question}><button onClick={() => setOpen(open === index ? -1 : index)} className="flex w-full items-center justify-between gap-4 py-6 text-left"><span className="text-[13px] font-bold">{faq.question}</span><ChevronDown className={`h-4 w-4 shrink-0 text-muted transition ${open === index ? 'rotate-180' : ''}`} /></button>{open === index && <p className="max-w-3xl pb-6 text-[12px] leading-6 text-muted">{faq.answer}</p>}</div>)}
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-paper p-5"><p className="text-[12px] font-semibold">Still need help? Reach the support team.</p><LinkButton to="/contact" variant="outline" size="sm">Contact support</LinkButton></div>
    </div>
  )
}

export function ContactPage() {
  const { toast } = useToastSafe()
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const { data: config } = usePublicConfig()

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('sending'); setError('')
    const form = new FormData(event.currentTarget)
    try {
      const response = await api.post('/public/contact', Object.fromEntries(form.entries()))
      setReference(response.data.reference as string)
      setStatus('sent')
      toast('Message received by the support team.', 'success')
    } catch (err) {
      setError(apiErrorMessage(err)); setStatus('idle')
    }
  }

  return (
    <div className="shell py-14 lg:py-20">
      <div className="grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
        <div><p className="eyebrow">Contact</p><h1 className="display mt-4 text-[clamp(3rem,5vw,4.5rem)] leading-[0.94]">A human<br /><span className="italic text-emerald">reads this.</span></h1><p className="mt-5 max-w-md text-[13px] leading-7 text-muted">Questions about a product, your application or a sensitive situation? Send a message or use the support channels below.</p>
          <div className="mt-8 space-y-3">{[{ icon: Mail, label: 'Email', value: config?.brand.support_email }, { icon: Phone, label: 'Phone', value: config?.brand.support_phone }, { icon: MapPin, label: 'Office', value: config?.brand.address }].map((item) => <div key={item.label} className="flex gap-3 rounded-xl border bg-paper p-4"><item.icon className="mt-0.5 h-4 w-4 text-emerald" /><div><p className="text-[9px] uppercase tracking-[0.12em] text-muted">{item.label}</p><p className="mt-1 text-[12px] font-semibold">{item.value}</p></div></div>)}</div>
          <Callout tone="info" title="Complaint?">Use the dedicated complaints procedure so your issue receives a reference and a tracked response.</Callout>
        </div>
        <div className="surface p-6 sm:p-8">
          {status === 'sent' ? <div className="py-10 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald" /><h2 className="display mt-5 text-[2rem]">Message received.</h2><p className="mt-2 text-[12px] text-muted">Reference: <span className="font-bold text-ink">{reference}</span></p><p className="mx-auto mt-3 max-w-sm text-[11px] leading-5 text-muted">We will respond to the email you provided. For urgent matters, call the support line.</p><button onClick={() => setStatus('idle')} className="btn-outline mt-6">Send another message</button></div> : (
            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2"><Field label="Full name"><input name="name" required className="input" placeholder="Your name" /></Field><Field label="Email"><input name="email" type="email" required className="input" placeholder="you@example.com" /></Field></div>
              <div className="grid gap-4 sm:grid-cols-2"><Field label="Phone (optional)"><input name="phone" className="input" placeholder="+234…" /></Field><Field label="Subject"><input name="subject" required className="input" placeholder="How can we help?" /></Field></div>
              <Field label="Message"><textarea name="message" required rows={6} minLength={10} className="input resize-none" placeholder="Share the context so we can route it properly." /></Field>
              {error && <p className="text-[11px] font-medium text-danger">{error}</p>}
              <button type="submit" disabled={status === 'sending'} className="btn-dark w-full">{status === 'sending' ? <><Spinner /> Sending…</> : <>Send message <ArrowRight className="h-3.5 w-3.5" /></>}</button>
              <p className="text-center text-[9px] text-muted">By sending this message you agree to the privacy notice. Do not include BVN, NIN or full card numbers.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export function SupportPage() {
  return (
    <div className="shell py-14 lg:py-20">
      <div className="overflow-hidden rounded-[1.5rem]">
        <PageHero
          eyebrow="Customer support"
          title={<>Help, without<br /><span className="italic text-gold">the runaround.</span></>}
          copy="We aim to acknowledge complaints within 48 hours and keep you updated until resolution."
          primary={{ label: 'Log a complaint', to: '/complaints' }}
          secondary={{ label: 'Read the FAQ', to: '/faq' }}
          points={['48h acknowledgement', 'Tracked reference', 'Human escalation']}
        />
      </div>
      <div data-reveal-stagger className="mt-10 grid gap-4 md:grid-cols-3">
        {[
          { icon: LifeBuoyIcon, title: 'In-app support', copy: 'Sign in and open Support to log a complaint with a tracked reference.' },
          { icon: Phone, title: 'Call us', copy: 'Mon–Sat, 8:00–18:00 WAT. Use the number in the footer.' },
          { icon: Mail, title: 'Email', copy: 'Send details to the support address. Avoid sensitive identifiers in email.' },
        ].map((item) => <div key={item.title} className="surface p-6"><item.icon className="h-5 w-5 text-emerald" /><p className="mt-4 text-[14px] font-bold">{item.title}</p><p className="mt-2 text-[11.5px] leading-6 text-muted">{item.copy}</p></div>)}
      </div>
      <div data-reveal-stagger className="mt-8 grid gap-4 lg:grid-cols-2">
        <div className="surface p-6"><h2 className="text-[15px] font-bold">Before you contact us</h2><ul className="mt-4 space-y-3 text-[11.5px] leading-5 text-muted">{['Have your customer or loan reference ready.', 'For payment issues, include the receipt or provider reference.', 'Describe what happened and what outcome you need.', 'Never send your full BVN, NIN, PIN or card number.'].map((item) => <li key={item} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" />{item}</li>)}</ul></div>
        <div className="surface p-6"><h2 className="text-[15px] font-bold">Need to escalate?</h2><p className="mt-3 text-[11.5px] leading-6 text-muted">If a complaint is not resolved within the published timeline, ask for the compliance officer. You retain the right to escalate to the relevant Nigerian consumer protection or regulatory authority where applicable.</p><LinkButton to="/complaints" variant="outline" className="mt-4">Open complaints procedure</LinkButton></div>
      </div>
    </div>
  )
}

function LifeBuoyIcon(props: React.SVGProps<SVGSVGElement>) {
  return <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M5.7 5.7 9 9m6 6 3.3 3.3M18.3 5.7 15 9m-6 6-3.3 3.3" /></svg>
}

export function ComplaintsPage() {
  const { data: config } = usePublicConfig()
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setStatus('sending'); setError('')
    try {
      const form = new FormData(event.currentTarget)
      const response = await api.post('/public/complaints', Object.fromEntries(form.entries()))
      setReference(response.data.reference as string); setStatus('sent')
    } catch (err) { setError(apiErrorMessage(err)); setStatus('idle') }
  }

  return (
    <div className="shell py-14 lg:py-20">
      <div className="grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
        <div><p className="eyebrow">Complaints</p><h1 className="display mt-4 text-[clamp(3rem,5vw,4.5rem)] leading-[0.94]">We want to<br /><span className="italic text-emerald">make it right.</span></h1><p className="mt-5 max-w-lg text-[13px] leading-7 text-muted">A complaint is a signal, not an inconvenience. Every submission receives a reference, a recorded owner and a resolution trail.</p>
          <div className="mt-8 space-y-3">
            {[['Acknowledge', 'Within 48 hours'], ['Investigate', 'We may ask for supporting details'], ['Resolve', 'You receive a written outcome'], ['Escalate', 'Ask for the compliance officer if unresolved']].map(([title, copy], index) => <div key={title} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-soft text-[10px] font-bold text-emerald">{index + 1}</span><div><p className="text-[11.5px] font-bold">{title}</p><p className="text-[10px] text-muted">{copy}</p></div></div>)}
          </div>
          <p className="mt-6 text-[10.5px] leading-5 text-muted">Data protection contact: {config?.brand.support_email}. The platform records complaints and outcomes for accountability.</p>
        </div>
        <div className="surface p-6 sm:p-8">
          {status === 'sent' ? <div className="py-10 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald" /><h2 className="display mt-5 text-[2rem]">Complaint logged.</h2><p className="mt-2 text-[12px] text-muted">Reference <span className="font-bold text-ink">{reference}</span></p><p className="mt-3 text-[11px] leading-5 text-muted">We will acknowledge this within the published service standard. Keep the reference for follow-up.</p><LinkButton to="/support" variant="outline" className="mt-6">View support options</LinkButton></div> : (
            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2"><Field label="Full name"><input name="name" required className="input" /></Field><Field label="Email"><input name="email" type="email" required className="input" /></Field></div>
              <div className="grid gap-4 sm:grid-cols-2"><Field label="Phone"><input name="phone" className="input" /></Field><Field label="Category"><select name="category" className="input" required><option value="">Select…</option><option>Application</option><option>Repayment</option><option>KYC</option><option>Customer service</option><option>Security</option><option>Other</option></select></Field></div>
              <Field label="Subject"><input name="subject" required className="input" /></Field>
              <Field label="What happened?"><textarea name="description" required minLength={20} rows={6} className="input resize-none" placeholder="Include dates, references and the outcome you are seeking." /></Field>
              {error && <p className="text-[11px] text-danger">{error}</p>}
              <button type="submit" disabled={status === 'sending'} className="btn-dark w-full">{status === 'sending' ? <><Spinner /> Logging…</> : 'Submit complaint'}</button>
              <p className="text-center text-[9px] text-muted">Do not include full BVN, NIN, card numbers or passwords.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export function LegalPage({ type }: { type: 'privacy' | 'terms' }) {
  const isPrivacy = type === 'privacy'
  const sections = isPrivacy ? privacySections : termsSections
  return (
    <div className="shell py-14 lg:py-20">
      <div className="max-w-3xl"><Badge tone="neutral">Version 1.0 · Phase 1 simulation</Badge><h1 className="display mt-4 text-[clamp(2.8rem,5vw,4.4rem)] leading-[0.95]">{isPrivacy ? 'Privacy notice' : 'Terms & conditions'}</h1><p className="mt-4 text-[12px] text-muted">Last updated {new Date().toLocaleDateString('en-NG', { day: '2-digit', month: 'long', year: 'numeric' })}. This document should receive legal review before commercial activation.</p></div>
      <div className="mt-10 grid gap-8 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block"><div className="sticky top-28 space-y-2 border-l pl-4">{sections.map((section, index) => <a key={section.title} href={`#section-${index}`} className="block text-[11px] text-muted hover:text-emerald">{section.title}</a>)}</div></aside>
        <article className="max-w-3xl space-y-8">
          <Callout tone="warning" title="Regulatory context">{isPrivacy ? 'Budget S Bank processes personal data in line with the Nigeria Data Protection Act 2023 and applicable NDPC requirements. This notice describes the Phase 1 simulation environment and should be reviewed by qualified counsel.' : 'Budget S Bank is not currently a licensed lender or deposit-taking institution. Live disbursement is disabled. These terms govern the Phase 1 simulation and application-processing environment and require legal review before commercial activation.'}</Callout>
          {sections.map((section, index) => <section key={section.title} id={`section-${index}`} className="scroll-mt-28"><h2 className="text-[16px] font-bold">{index + 1}. {section.title}</h2><div className="mt-3 space-y-2 text-[12px] leading-6 text-muted">{section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div></section>)}
          <div className="rounded-xl border bg-paper p-5 text-[11px] leading-6 text-muted">Questions about this document should be directed to the support or data protection contact published on the Contact page. This content is not legal advice.</div>
        </article>
      </div>
    </div>
  )
}

const privacySections = [
  { title: 'Who we are', body: ['Budget S Bank is a financial technology platform operated by the Budget S Bank business. References to “we”, “us” or “our” mean that business. The platform is in Phase 1 simulation and application-processing mode.'] },
  { title: 'Data we collect', body: ['We collect identity, contact, address, employment or business, financial, KYC document, device, authentication, transaction and communication data. We collect only what is needed to operate the service, meet legal obligations and protect the platform.'] },
  { title: 'Lawful basis', body: ['We rely on consent, contract performance, legal obligation, and legitimate interests such as fraud prevention and service security. Consent can be withdrawn, but withdrawal may limit the service we can provide.'] },
  { title: 'Sensitive identity data', body: ['BVN and NIN values are not displayed in full in dashboards, logs or notifications. We store only last digits and hashed references where needed. We do not store raw fingerprint data or facial biometric templates on the application server. Authorised verification providers will be used only when the business holds the required eligibility and consent.'] },
  { title: 'How we use data', body: ['To create and secure accounts, verify identity, assess applications, generate schedules, record repayments, send service messages, prevent fraud, maintain audit trails, produce reports and comply with lawful requests. We do not sell personal data.'] },
  { title: 'Sharing', body: ['We may share data with authorised verification, payment, communication and insurance providers, professional advisers, regulators and law enforcement where legally required. Provider access remains disabled until credentials and agreements are in place.'] },
  { title: 'Retention and security', body: ['Records are retained for the period required by applicable law, accounting rules and dispute resolution. We use access controls, encryption in transit, private document storage, hashed credentials, rate limiting and audit logging. No system is completely secure, but we design for defence in depth.'] },
  { title: 'Your rights', body: ['Under the NDPA you may request access, correction, deletion or restriction, object to certain processing, withdraw consent and lodge a complaint with the NDPC. Contact the data protection contact published on the site. We may need to verify your identity before acting.'] },
  { title: 'Cookies and sessions', body: ['We use essential cookies for authentication, CSRF protection and session security. We do not use advertising trackers in Phase 1.'] },
  { title: 'Changes and contact', body: ['We may update this notice and will publish the new version with a revision date. For privacy requests, use the published support or data protection contact.'] },
]

const termsSections = [
  { title: 'The service', body: ['Budget S Bank provides a digital application, calculation and financial planning environment. Phase 1 is a simulation and application-processing environment. No live loan disbursement is available through the platform at this stage.'] },
  { title: 'No offer or guarantee', body: ['Calculations are illustrations, not offers of credit. A loan only exists when an application is approved by authorised staff, the customer accepts the agreement, and funds are released through an authorised process. Approval is never guaranteed.'] },
  { title: 'Eligibility and verification', body: ['You must be at least 18, provide accurate information, complete KYC and maintain a verified phone and email. We may request additional information and may decline or cancel an application where information is inaccurate, affordability is insufficient or legal requirements are not met.'] },
  { title: 'Pricing and disclosure', body: ['The initial pricing model uses 6% monthly simple interest, 5% insurance once on principal, a 5% annual charge prorated by months, and a refundable 10% security deposit held separately. The full cost and schedule are disclosed before acceptance. Pricing is subject to legal and consumer-protection review before commercial activation.'] },
  { title: 'Security deposit', body: ['The security deposit is refundable, tracked separately and is not income or interest. It may be withheld from principal or collected separately depending on the active configuration. Refund conditions are stated in the loan agreement and applicable law.'] },
  { title: 'Repayments and early settlement', body: ['Repayments are due on the schedule in your agreement. You may request an early settlement quote. Rebates and adjustments follow the agreement. Payments are only treated as successful when confirmed through an authorised record or provider confirmation.'] },
  { title: 'Payments and reversals', body: ['Financial records are immutable. Errors are corrected by reversal entries rather than deletion. You must not upload a screenshot as proof of payment; confirmation requires provider verification or authorised reconciliation.'] },
  { title: 'Savings & Goals', body: ['Savings & Goals is a planning tool. It does not accept, hold, invest or insure deposits in Phase 1, and planned contributions are not bank balances. No return, dividend or interest is promised.'] },
  { title: 'Acceptable use and security', body: ['You must not attempt unauthorised access, scrape data, impersonate another person, upload malicious files, or use the assistant to bypass permissions. We may suspend accounts and preserve evidence where abuse is suspected.'] },
  { title: 'Complaints', body: ['Complaints should be submitted through the complaints procedure. We aim to acknowledge within the published service standard and will provide a written outcome. You retain any statutory escalation rights.'] },
  { title: 'Liability and governing law', body: ['To the extent permitted by law, the platform is provided without implied guarantees. Nothing excludes liability that cannot lawfully be excluded. These terms are governed by the laws of the Federal Republic of Nigeria.'] },
]

function useToastSafe() {
  const context = useToast()
  return { toast: context.push }
}

export function PageShell({ children }: { children: ReactNode }) {
  return <div className="shell py-14">{children}</div>
}
