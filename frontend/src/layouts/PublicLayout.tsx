import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowUpRight, Menu, X } from 'lucide-react'
import { BrandLogo } from '../components/BrandLogo'
import { LinkButton } from '../components/UI'
import { useAuth } from '../context/AuthContext'
import { usePublicConfig } from '../hooks/usePublicConfig'
import { AiAssistant } from '../components/AiAssistant'
import { ScrollMotion } from '../components/ScrollMotion'
import { replayBrandIntro } from '../components/BrandIntro'
import { cn } from '../lib/format'

const nav = [
  { to: '/banking', label: 'Banking' },
  { to: '/loans/personal', label: 'Personal loans' },
  { to: '/loans/business', label: 'Business loans' },
  { to: '/calculator', label: 'Calculator' },
  { to: '/savings-goals', label: 'Savings & Goals' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/about', label: 'About' },
]

export function PublicLayout() {
  const { user, loading } = useAuth()
  const { data: config } = usePublicConfig()
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  useEffect(() => { setMenuOpen(false); window.scrollTo({ top: 0, behavior: 'instant' }) }, [location.pathname])

  return (
    <div className="min-h-screen bg-cream">
      <ScrollMotion />
      <div className="bg-ink px-5 py-2 text-center text-[10px] font-semibold tracking-[0.04em] text-white/65">
        <span className="text-gold">Simulation environment</span> · Budget S Bank is a trading name of Budget Save International Limited. Neither is a licensed bank. Live banking and disbursement are disabled.
      </div>

      <header className="sticky top-0 z-50 border-b border-line/80 bg-cream/92 backdrop-blur-xl">
        <div className="shell flex h-[76px] items-center justify-between gap-6">
          <BrandLogo to="/" size="md" />

          <nav className="hidden items-center gap-6 xl:flex">
            {nav.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => cn('nav-link', isActive && 'text-emerald')}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-2 lg:flex">
            {!loading && user ? (
              <LinkButton to={user.is_admin ? '/admin' : '/portal'} variant="dark" size="sm">
                {user.is_admin ? 'Command centre' : 'My portal'} <ArrowUpRight className="h-3.5 w-3.5" />
              </LinkButton>
            ) : (
              <>
                <LinkButton to="/login" variant="ghost" size="sm">Sign in</LinkButton>
                <LinkButton to="/register" variant="dark" size="sm">Open account</LinkButton>
              </>
            )}
          </div>

          <button onClick={() => setMenuOpen((v) => !v)} className="grid h-10 w-10 place-items-center rounded-full border bg-paper text-ink lg:hidden" aria-label="Toggle navigation">
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <div className="border-t bg-paper px-5 pb-6 pt-4 lg:hidden">
            <div className="flex flex-col gap-1">
              {nav.map((item) => <Link key={item.to} to={item.to} className="rounded-lg px-3 py-3 text-[13px] font-semibold text-ink hover:bg-cream">{item.label}</Link>)}
              <div className="my-3 h-px bg-line" />
              {user ? (
                <LinkButton to={user.is_admin ? '/admin' : '/portal'} variant="primary">Open {user.is_admin ? 'command centre' : 'my portal'}</LinkButton>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <LinkButton to="/login" variant="outline">Sign in</LinkButton>
                  <LinkButton to="/register" variant="primary">Open account</LinkButton>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="relative min-h-[60vh]" data-auto-reveal={location.pathname !== '/' ? '' : undefined}>
        <div className="public-louvre" aria-hidden="true" />
        <div key={location.pathname} className="page-enter relative z-[1]"><Outlet /></div>
      </main>

      <footer className="mt-24 bg-ink text-white">
        <div className="shell py-14">
          <div className="grid gap-12 lg:grid-cols-[1.4fr_2fr]">
            <div>
              <BrandLogo to="/" variant="light" size="lg" full />
              <p className="mt-5 max-w-sm text-[13px] leading-6 text-white/55">{config?.brand.tagline}</p>
              <div className="mt-6 space-y-1 text-[12px] text-white/50">
                <p>{config?.brand.support_email}</p>
                <p>{config?.brand.support_phone}</p>
                <p>{config?.brand.address}</p>
              </div>
              <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/60">
                <span className="h-1.5 w-1.5 rounded-full bg-gold" /> Simulation mode · no live disbursement
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { title: 'Bank', links: [['Banking services', '/banking'], ['Accounts', '/banking'], ['Transfers', '/banking'], ['Savings', '/banking'], ['Statements', '/banking']] },
                { title: 'Borrow', links: [['Personal loans', '/loans/personal'], ['Business loans', '/loans/business'], ['Loan calculator', '/calculator'], ['Eligibility', '/eligibility']] },
                { title: 'Plan', links: [['Savings & Goals', '/savings-goals'], ['Property planner', '/savings-goals'], ['How it works', '/how-it-works'], ['About', '/about']] },
                { title: 'Help', links: [['FAQ', '/faq'], ['Contact', '/contact'], ['Support', '/support'], ['Complaints', '/complaints']] },
                { title: 'Legal', links: [['Privacy', '/privacy'], ['Terms', '/terms'], ['Complaints policy', '/complaints'], ['Regulatory status', '/about#regulation']] },
              ].map((column) => (
                <div key={column.title}>
                  <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.16em] text-gold">{column.title}</p>
                  <div className="flex flex-col gap-2.5">
                    {column.links.map(([label, href]) => <Link key={label} to={href} className="text-[12px] text-white/55 transition hover:text-white">{label}</Link>)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-12 border-t border-white/10 pt-6">
            <p className="max-w-4xl text-[10.5px] leading-5 text-white/35">
              Budget S Bank is a trading name of Budget Save International Limited, a financial technology and loan application platform. Neither Budget S Bank nor Budget Save International Limited is a licensed bank, microfinance bank, or deposit-taking institution. Phase 1 runs in a controlled simulation environment: applications and calculations are functional, while live loan disbursement, public deposit-taking, savings collections and dividend payments remain disabled pending the required regulatory authorisations and authorised provider agreements. Nothing on this site is a guarantee of credit approval or financial return. Pricing illustrations are subject to legal and consumer-protection review and final agreement terms.
            </p>
            <div className="mt-5 flex flex-col gap-3 text-[10px] text-white/35 sm:flex-row sm:items-center sm:justify-between">
              <p>© {new Date().getFullYear()} {config?.brand.legal_name ?? 'Budget S Bank'}. All rights reserved.</p>
              <p className="flex items-center gap-4">NDPA 2023 · FCCPC consumer protection · <Link to="/staff/login" className="text-white/45 underline-offset-2 hover:text-white hover:underline">Staff access</Link> · <button type="button" onClick={replayBrandIntro} className="text-gold underline-offset-2 hover:text-white hover:underline">Replay brand animation</button></p>
            </div>
          </div>
        </div>
      </footer>
      <AiAssistant />
    </div>
  )
}
