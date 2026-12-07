import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight, ArrowUpRight, BriefcaseBusiness, Check, ChevronDown, Fingerprint, GraduationCap,
  Home, Landmark, LockKeyhole, Scale, ShieldCheck, Sparkles, Target, Wallet,
} from 'lucide-react'
import { api } from '../../lib/api'
import { money, percent } from '../../lib/format'
import type { LoanProduct } from '../../types'
import { usePublicConfig } from '../../hooks/usePublicConfig'
import { LoanCalculatorCard } from '../../components/LoanCalculatorCard'
import { Badge, Callout, LinkButton, SectionHeading } from '../../components/UI'
import { BrandLogo } from '../../components/BrandLogo'
import { PhoneShowcase } from '../../components/PhoneShowcase'

export function HomePage() {
  const { data: config } = usePublicConfig()
  const { data: products } = useQuery({
    queryKey: ['public-products'],
    queryFn: async () => (await api.get('/public/products')).data.data as LoanProduct[],
  })

  return (
    <>
      <section className="relative overflow-hidden border-b">
        <div className="absolute inset-0 paper-grid opacity-70" />
        <div data-parallax="0.06" className="absolute -right-40 top-0 h-[600px] w-[600px] rounded-full bg-emerald/[0.06] blur-3xl" />
        <div data-parallax="0.1" className="absolute bottom-0 left-1/4 h-56 w-56 rounded-full bg-gold/[0.08] blur-3xl" />

        <div className="shell relative grid items-center gap-10 pb-14 pt-12 lg:grid-cols-[1.02fr_.98fr] lg:gap-14 lg:pb-20 lg:pt-16">
          <div className="animate-rise">
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <Badge tone="green" dot>Built for Nigerian ambition</Badge>
              <Badge tone="gold">Simulation-first lending</Badge>
            </div>
            <h1 className="display text-[clamp(3.2rem,6.4vw,5.9rem)] leading-[0.92]">
              Financial<br />
              <span className="italic text-emerald">momentum,</span><br />
              without guesswork.
            </h1>
            <p className="mt-6 max-w-xl text-[14px] leading-7 text-muted">
              Clear personal and business loans. A repayment plan you can see before you commit.
              And a savings planner for the things you are building next.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <LinkButton to="/register" variant="dark" size="lg">Open your account <ArrowUpRight className="h-4 w-4" /></LinkButton>
              <LinkButton to="/calculator" variant="outline" size="lg">Try the calculator</LinkButton>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-[10.5px] font-semibold text-muted">
              <span className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 text-emerald" /> Private KYC vault</span>
              <span className="flex items-center gap-2"><Scale className="h-3.5 w-3.5 text-emerald" /> No hidden fees</span>
              <span className="flex items-center gap-2"><Fingerprint className="h-3.5 w-3.5 text-emerald" /> Maker-checker controls</span>
            </div>
          </div>

          <div className="animate-rise lg:pl-2" style={{ animationDelay: '120ms' }}>
            <div className="relative">
              <div className="absolute -left-4 -top-4 hidden h-24 w-24 rounded-full border border-gold/30 sm:block" />
              <LoanCalculatorCard initialAmount={100000} initialMonths={6} title="The loan studio" />
              <div className="mt-3 flex items-center justify-between px-1 text-[9px] text-muted">
                <span>Powered by the same pricing engine as every application.</span>
                <span className="font-bold uppercase tracking-[0.1em] text-emerald">NGN</span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative border-t bg-paper/70">
          <div data-reveal-stagger className="shell grid grid-cols-2 divide-x divide-line md:grid-cols-4">
            {[
              ['6%', 'Monthly simple interest'],
              ['₦10k–₦50m', 'Configurable loan range'],
              ['48h', 'Complaint acknowledgement target'],
              ['100%', 'Ledger-balanced transactions'],
            ].map(([value, label], index) => (
              <div key={label} className={`px-4 py-5 sm:px-6 ${index > 1 ? 'border-t md:border-t-0' : ''}`}>
                <p className="font-display text-[1.5rem] leading-none tracking-[-0.03em]">{value}</p>
                <p className="mt-1.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-muted">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>


      <section className="relative overflow-hidden border-b bg-paper">
        <div className="absolute inset-0 paper-grid opacity-40" />
        <div className="absolute -left-24 top-10 h-72 w-72 rounded-full bg-emerald/[0.06] blur-3xl" />
        <div className="shell relative grid items-center gap-10 py-16 lg:grid-cols-[1.05fr_.95fr] lg:gap-14 lg:py-24">
          <div data-reveal="left">
            <div className="mb-5 flex items-center gap-3 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald"><span className="h-px w-8 bg-emerald/50" /> Money for real life</div>
            <h2 className="campaign-title">Life happens.<br /><span>Your plan<br />keeps moving.</span></h2>
            <p className="mt-6 max-w-lg text-[13px] leading-7 text-muted">School fees. A stock order. Rent. The car that finally gives up. Budget S gives you a clear cost, a fixed schedule and a human review — so a real-life moment does not become a financial blind spot.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <LinkButton to="/register" variant="dark">Start an application <ArrowRight className="h-3.5 w-3.5" /></LinkButton>
              <LinkButton to="/calculator" variant="outline">See the full cost</LinkButton>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[9px] font-semibold uppercase tracking-[0.1em] text-muted">
              <span className="flex items-center gap-1.5"><ShieldCheck className="h-3 w-3 text-emerald" /> No hidden charges</span>
              <span className="flex items-center gap-1.5"><Scale className="h-3 w-3 text-emerald" /> Human decision</span>
              <span className="flex items-center gap-1.5"><LockKeyhole className="h-3 w-3 text-emerald" /> Private KYC</span>
            </div>
            <p className="mt-4 text-[8.5px] text-muted">Illustrative campaign. Approval is never guaranteed. Live disbursement remains disabled.</p>
          </div>

          <div data-reveal="right" className="money-fan" aria-label="Illustrative Budget S value cards">
            <div className="fan-orbit" aria-hidden="true" />
            <div className="fan-glow" aria-hidden="true" />
            <article className="fan-card fan-1">
              <div className="fan-note-top"><span>BUDGET S</span><span>LOAN PLAN</span></div>
              <p className="fan-note-label">Working capital</p>
              <p className="fan-note-amount">₦500,000</p>
              <div className="fan-note-foot"><span>Illustrative value</span><span className="fan-note-mark">S</span></div>
            </article>
            <article className="fan-card fan-2">
              <div className="fan-note-top"><span>BUDGET S</span><span>PERSONAL</span></div>
              <p className="fan-note-label">A clear next step</p>
              <p className="fan-note-amount">₦250,000</p>
              <div className="fan-note-foot"><span>Illustrative value</span><span className="fan-note-mark">S</span></div>
            </article>
            <article className="fan-card fan-3">
              <div className="fan-note-top"><span>BUDGET S</span><span>SAVINGS GOAL</span></div>
              <p className="fan-note-label">Planned, not deposited</p>
              <p className="fan-note-amount">₦100,000</p>
              <div className="fan-note-foot"><span>Illustrative value</span><span className="fan-note-mark">S</span></div>
            </article>
            <article className="fan-card fan-4">
              <div className="fan-note-top"><span>BUDGET S</span><span>TRANSPARENT</span></div>
              <p className="fan-note-label">Built on transparency</p>
              <p className="fan-note-amount">6%<span className="fan-note-small"> / month</span></p>
              <div className="fan-note-foot"><span>Simple interest</span><span className="fan-note-mark">S</span></div>
            </article>
            <div className="fan-badge"><span className="h-1.5 w-1.5 rounded-full bg-emerald" /> Transparent from the first naira</div>
          </div>
        </div>
      </section>

      <section className="shell py-20 lg:py-28">
        <SectionHeading
          eyebrow="Two ways to move"
          title={<>Capital for life.<br /><span className="italic text-emerald">Structure</span> for work.</>}
          copy="Choose the lane that fits the moment. Both products use the same transparent pricing engine, repayment schedule and approval controls."
          action={<LinkButton to="/loans/personal" variant="outline">Compare products <ArrowRight className="h-3.5 w-3.5" /></LinkButton>}
        />

        <div data-reveal-stagger className="mt-10 grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
          <article className="group relative overflow-hidden rounded-[1.4rem] border bg-paper p-7 transition hover:shadow-[var(--shadow-lift)] sm:p-9">
            <div className="absolute right-0 top-0 h-40 w-40 rounded-bl-[5rem] bg-emerald-soft/80" />
            <div className="relative">
              <span className="grid h-11 w-11 place-items-center rounded-full border border-emerald/15 bg-emerald-soft text-emerald"><Wallet className="h-5 w-5" /></span>
              <p className="eyebrow mt-7">Personal financing</p>
              <h3 className="display mt-3 text-[2rem] leading-none">Room to breathe.</h3>
              <p className="mt-3 max-w-md text-[13px] leading-6 text-muted">School fees, rent, medical needs, a fresh start. Fixed monthly instalments and a schedule you can see before you sign.</p>
              <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-[11px] font-semibold">
                <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald" /> From ₦20,000</span>
                <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald" /> 1–24 months</span>
                <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald" /> No collateral for selected products</span>
              </div>
              <Link to="/loans/personal" className="mt-8 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-emerald">Explore personal loans <ArrowUpRight className="h-3.5 w-3.5" /></Link>
            </div>
          </article>

          <article className="group relative overflow-hidden rounded-[1.4rem] bg-ink p-7 text-white sm:p-9">
            <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full border border-gold/20" />
            <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full border border-white/10" />
            <div className="relative">
              <span className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-gold"><BriefcaseBusiness className="h-5 w-5" /></span>
              <p className="mt-7 text-[10px] font-bold uppercase tracking-[0.18em] text-gold">Business financing</p>
              <h3 className="display mt-3 text-[2rem] leading-none">Build the next thing.</h3>
              <p className="mt-3 max-w-md text-[13px] leading-6 text-white/55">Working capital for inventory, equipment and expansion. Guarantor-backed options and a clear view of the full cost.</p>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-3 text-[11px] font-semibold text-white/70">
                <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-gold" /> Up to ₦5m</span>
                <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-gold" /> 6–18 months</span>
                <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-gold" /> Guarantor workflow</span>
              </div>
              <Link to="/loans/business" className="mt-8 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-gold">Explore business loans <ArrowUpRight className="h-3.5 w-3.5" /></Link>
            </div>
          </article>
        </div>

        {products && products.length > 0 && (
          <div data-reveal-stagger className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <Link key={product.id} to={product.category === 'business' ? '/loans/business' : '/loans/personal'} className="rounded-xl border bg-paper/70 p-4 transition hover:border-emerald/30 hover:bg-paper">
                <p className="text-[11.5px] font-bold">{product.name}</p>
                <p className="mt-1 text-[9.5px] text-muted">{money(product.min_amount)} – {money(product.max_amount)}</p>
                <p className="mt-3 text-[9px] font-bold uppercase tracking-[0.1em] text-emerald">{percent(Number(product.monthly_interest_rate) * 100)} monthly</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="border-y bg-paper">
        <div className="shell py-20 lg:py-28">
          <SectionHeading
            eyebrow="How it works"
            title={<>From intent to <span className="italic text-emerald">instalment</span>, in four clear moves.</>}
            copy="No mystery. Each step tells you what is happening, what we need and who is accountable."
            action={<LinkButton to="/how-it-works" variant="outline">See the full journey</LinkButton>}
          />
          <div data-reveal-stagger className="mt-12 grid gap-px overflow-hidden rounded-[1.2rem] border bg-line md:grid-cols-2 lg:grid-cols-4">
            {[
              ['01', 'Tell us what you need', 'Choose a product, amount and duration. The calculator shows the complete cost before you apply.', 'Apply in minutes'],
              ['02', 'Verify your identity', 'Complete your profile and secure KYC. Identity data stays private and access is restricted.', 'Encrypted vault'],
              ['03', 'Independent review', 'A credit officer reviews your application. Approval follows maker-checker controls.', 'Human decision'],
              ['04', 'Accept and activate', 'Accept your agreement. Live disbursement only runs through an authorised provider after regulatory approval.', 'Controlled release'],
            ].map(([number, title, copy, tag]) => (
              <article key={number} className="bg-paper p-6 lg:p-7">
                <div className="flex items-center justify-between">
                  <span className="font-display text-[2rem] leading-none text-gold">{number}</span>
                  <span className="text-[8px] font-bold uppercase tracking-[0.13em] text-muted">{tag}</span>
                </div>
                <h3 className="mt-7 text-[14px] font-bold">{title}</h3>
                <p className="mt-2 text-[11.5px] leading-6 text-muted">{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <PhoneShowcase />

      <section className="relative overflow-hidden bg-ink py-20 text-white lg:py-28">
        <div className="absolute inset-0 opacity-20 paper-grid" />
        <div className="absolute -left-20 top-20 h-80 w-80 rounded-full bg-emerald/20 blur-3xl" />
        <div className="shell relative grid gap-12 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <div data-reveal="left">
            <p className="eyebrow !text-gold">Designing for trust</p>
            <h2 className="display mt-4 text-[2.6rem] leading-[0.98] sm:text-[3.4rem]">Security is the product.<br /><span className="italic text-gold">Not a footnote.</span></h2>
            <p className="mt-5 max-w-lg text-[13px] leading-7 text-white/55">
              Sensitive records stay private, financial postings are immutable, and no single person can approve and release the same loan. That is how a serious financial platform should feel.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              {['Role-based access', 'Audit trail', 'Private documents', 'Idempotent payments', 'Double-entry ledger'].map((item) => <span key={item} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[9.5px] font-semibold text-white/65">{item}</span>)}
            </div>
          </div>
          <div data-reveal="right" className="grid gap-px overflow-hidden rounded-[1.2rem] border border-white/10 bg-white/10 sm:grid-cols-2">
            {[
              { icon: LockKeyhole, title: 'Private by default', copy: 'KYC documents are stored outside the public web root. BVN and NIN values are never displayed in full.' },
              { icon: Fingerprint, title: 'You control access', copy: 'Customers only see their own records. Staff permissions are granted by role and checked server-side.' },
              { icon: Scale, title: 'Balanced books', copy: 'Every disbursement, repayment and refund posts to a balanced double-entry ledger. Reversals replace deletion.' },
              { icon: ShieldCheck, title: 'Regulation first', copy: 'Live lending is gated outside the database. An ordinary admin switch cannot bypass the compliance control.' },
            ].map((item) => (
              <div key={item.title} className="bg-ink p-6">
                <item.icon className="h-5 w-5 text-gold" />
                <p className="mt-4 text-[12px] font-bold">{item.title}</p>
                <p className="mt-1.5 text-[10.5px] leading-5 text-white/45">{item.copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="shell py-20 lg:py-28">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.05fr] lg:items-center">
          <div data-reveal="left">
            <p className="eyebrow">Budget S Savings & Goals</p>
            <h2 className="display mt-4 text-[2.6rem] leading-[0.98] sm:text-[3.4rem]">A plan for the<br /><span className="italic text-emerald">next version</span> of you.</h2>
            <p className="mt-5 max-w-lg text-[13px] leading-7 text-muted">
              Borrowing is only one part of money. Build a property fund, plan rent, prepare for school or create a business reserve — with a contribution rhythm that fits real life.
            </p>
            <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                [Home, 'Property & land'], [GraduationCap, 'Education'], [BriefcaseBusiness, 'Business'], [Target, 'Custom goals'], [Landmark, 'Rent planning'], [Wallet, 'Emergency fund'],
              ].map(([Icon, label]) => (
                <div key={label as string} className="flex items-center gap-2 rounded-lg border bg-paper px-3 py-2.5 text-[10px] font-semibold"><Icon className="h-3.5 w-3.5 text-emerald" /> {label as string}</div>
              ))}
            </div>
            <Callout tone="warning" title="Planner only in Phase 1">
              The module records intentions and planned contributions. It does not collect or hold customer deposits.
            </Callout>
            <div className="mt-7 flex flex-wrap gap-3">
              <LinkButton to="/savings-goals" variant="primary">Explore the planner</LinkButton>
              <LinkButton to="/register" variant="outline">Create a free account</LinkButton>
            </div>
          </div>

          <div data-reveal="right" className="relative">
            <div className="absolute -right-5 -top-5 h-28 w-28 rounded-full border border-gold/30" />
            <div className="surface overflow-hidden">
              <div className="flex items-center justify-between border-b bg-cream/70 px-5 py-3.5">
                <div className="flex items-center gap-2"><Target className="h-4 w-4 text-emerald" /><span className="text-[11px] font-bold">Land at Ibeju-Lekki</span></div>
                <Badge tone="gold" dot>Planning</Badge>
              </div>
              <div className="p-5 sm:p-6">
                <div className="flex items-end justify-between">
                  <div><p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted">Target</p><p className="display mt-1 text-[2.1rem] leading-none">₦5,000,000</p></div>
                  <span className="rounded-full bg-emerald-soft px-2.5 py-1 text-[10px] font-bold text-emerald">30%</span>
                </div>
                <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full w-[30%] rounded-full bg-emerald" /></div>
                <div className="mt-2 flex justify-between text-[9.5px] text-muted"><span>Planned ₦1,500,000</span><span>18 months remaining</span></div>
                <div className="mt-6 grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-line">
                  {[['Monthly plan', '₦250,000'], ['Agency fee', '₦150,000'], ['Legal + survey', '₦350,000']].map(([label, value]) => (
                    <div key={label} className="bg-paper p-3"><p className="text-[8px] uppercase tracking-[0.1em] text-muted">{label}</p><p className="mt-1 text-[11px] font-bold">{value}</p></div>
                  ))}
                </div>
                <div className="mt-5 flex items-center gap-2 rounded-lg bg-ink px-3.5 py-3 text-white">
                  <Sparkles className="h-4 w-4 text-gold" />
                  <p className="text-[10px] leading-4 text-white/65">Add agency, legal and survey costs so the target reflects the whole purchase.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y bg-paper">
        <div className="shell py-20 lg:py-24">
          <div data-reveal-stagger className="grid gap-10 lg:grid-cols-[.8fr_1.2fr]">
            <SectionHeading eyebrow="Questions, answered" title={<>Read before<br /><span className="italic text-emerald">you borrow.</span></>} copy="The things that matter, in plain language. More detail lives in the full FAQ." action={<LinkButton to="/faq" variant="outline" size="sm">Full FAQ <ArrowRight className="h-3.5 w-3.5" /></LinkButton>} />
            <FaqList />
          </div>
        </div>
      </section>

      <section className="shell py-20">
        <div data-reveal="scale" className="relative overflow-hidden rounded-[1.5rem] bg-emerald-deep px-6 py-12 text-white sm:px-10 lg:px-14">
          <div className="absolute -right-16 -top-20 h-72 w-72 rounded-full border border-gold/25" />
          <div className="absolute -bottom-20 right-24 h-56 w-56 rounded-full bg-gold/10 blur-2xl" />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="eyebrow !text-gold">Your next move</p>
              <h2 className="display mt-4 text-[2.5rem] leading-[0.98] sm:text-[3.4rem]">Start with the<br /><span className="italic text-gold">numbers.</span> Then decide.</h2>
              <p className="mt-4 max-w-xl text-[13px] leading-6 text-white/55">Create an account, complete your profile and see exactly what a loan would cost — before a human ever reviews it.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <LinkButton to="/register" variant="gold" size="lg">Open your account <ArrowUpRight className="h-4 w-4" /></LinkButton>
              <LinkButton to="/contact" variant="outline" size="lg" className="!border-white/20 !bg-white/5 !text-white hover:!bg-white/10">Talk to support</LinkButton>
            </div>
          </div>
          <div className="relative mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-5 text-[9.5px] text-white/40">
            <span className="flex items-center gap-1.5"><BrandLogo to="/" wordmark={false} size="sm" /> <span>Budget S</span></span>
            <span>No live disbursement</span><span>No deposit-taking</span><span>No guaranteed approval</span><span>Regulatory status: {config?.regulatory.status ?? 'unapproved'}</span>
          </div>
        </div>
      </section>
    </>
  )
}

const faqs = [
  ['How is my repayment calculated?', 'Simple interest at 6% per month on the principal, plus a one-off 5% insurance charge and a 5% annual charge prorated by months. Your schedule shows every instalment.'],
  ['Is the security deposit an extra fee?', 'No. The 10% security deposit is refundable and held separately from income. It is not added to the interest or recognised as revenue.'],
  ['Can I repay early?', 'Yes. The portal can produce an early settlement quote. Unearned future interest and charges may be rebated according to your agreement.'],
  ['What identity documents do I need?', 'A government-issued ID, proof of address and a clear selfie. Identity numbers are stored masked and never shown in full.'],
  ['Is Budget S a licensed lender?', 'Not yet. Budget S is not a licensed bank, microfinance bank or deposit-taking institution. Live disbursement is disabled until regulatory authorisation and authorised provider agreements are in place.'],
]

function FaqList() {
  const [open, setOpen] = useState(0)
  return (
    <div className="divide-y border-t">
      {faqs.map(([question, answer], index) => (
        <div key={question}>
          <button onClick={() => setOpen(open === index ? -1 : index)} className="flex w-full items-center justify-between gap-4 py-5 text-left">
            <span className="text-[12.5px] font-bold">{question}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted transition ${open === index ? 'rotate-180' : ''}`} />
          </button>
          {open === index && <p className="max-w-xl pb-5 text-[11.5px] leading-6 text-muted">{answer}</p>}
        </div>
      ))}
    </div>
  )
}
