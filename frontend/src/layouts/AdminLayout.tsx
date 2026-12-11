import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight, Banknote, Bell, BookOpenCheck, Building2, Calculator, ChevronDown, ClipboardCheck, Coins, FileSearch, Gem,
  FileText, Gauge, HandCoins, Inbox, Landmark, LayoutDashboard, LifeBuoy, LogOut, Menu, Receipt,
  Search, Settings, ShieldCheck, Sparkles, UserRound, Users, Wallet, X,
} from 'lucide-react'
import { BrandLogo } from '../components/BrandLogo'
import { Badge } from '../components/UI'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { cn, initials, money, titleCase } from '../lib/format'
import { AiAssistant } from '../components/AiAssistant'
import { ScrollMotion } from '../components/ScrollMotion'

interface NavItem { to: string; label: string; icon: typeof Gauge; permission?: string; end?: boolean }
interface NavGroup { label: string; items: NavItem[] }

const groups: NavGroup[] = [
  { label: 'Command', items: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view', end: true },
    { to: '/admin/assistant', label: 'AI assistant', icon: Sparkles },
  ] },
  { label: 'Lending', items: [
    { to: '/admin/applications', label: 'Applications', icon: FileText, permission: 'applications.view' },
    { to: '/admin/kyc', label: 'KYC verification', icon: ShieldCheck, permission: 'kyc.view' },
    { to: '/admin/loans', label: 'Active loans', icon: Wallet, permission: 'loans.view' },
    { to: '/admin/products', label: 'Loan products', icon: Banknote, permission: 'products.view' },
    { to: '/admin/calculator', label: 'Loan calculator', icon: Calculator, permission: 'applications.view' },
  ] },
  { label: 'Operations', items: [
    { to: '/admin/customers', label: 'Customers', icon: Users, permission: 'customers.view' },
    { to: '/admin/leads', label: 'AI leads', icon: Inbox, permission: 'leads.view' },
    { to: '/admin/ajo', label: 'Ajo groups', icon: Users, permission: 'dashboard.view' },
    { to: '/admin/daily-savings', label: 'Daily savings', icon: Coins, permission: 'dashboard.view' },
    { to: '/admin/payments', label: 'Repayments', icon: Receipt, permission: 'payments.view' },
    { to: '/admin/collections', label: 'Collections', icon: HandCoins, permission: 'collections.view' },
    { to: '/admin/overdue', label: 'Overdue loans', icon: Gauge, permission: 'collections.view' },
    { to: '/admin/guarantors', label: 'Guarantors', icon: UserRound, permission: 'guarantors.manage' },
    { to: '/admin/deposits', label: 'Security deposits', icon: Landmark, permission: 'deposits.manage' },
    { to: '/admin/insurance', label: 'Insurance', icon: ClipboardCheck, permission: 'insurance.view' },
  ] },
  { label: 'Finance', items: [
    { to: '/admin/banking', label: 'Banking operations', icon: Landmark, permission: 'reports.view' },
    { to: '/admin/alatpay', label: 'ALATPay collections', icon: Building2, permission: 'reports.view' },
    { to: '/admin/payouts', label: 'Payouts', icon: ArrowUpRight, permission: 'reports.view' },
    { to: '/admin/investments', label: 'VIP investments', icon: Gem, permission: 'reports.view' },
    { to: '/admin/reports', label: 'Reports', icon: BookOpenCheck, permission: 'reports.view' },
  ] },
  { label: 'Control', items: [
    { to: '/admin/communications', label: 'Notifications', icon: Bell, permission: 'communications.view' },
    { to: '/admin/support', label: 'Support desk', icon: LifeBuoy, permission: 'support.view' },
    { to: '/admin/staff', label: 'Staff', icon: Users, permission: 'staff.view' },
    { to: '/admin/permissions', label: 'Permissions', icon: ShieldCheck, permission: 'staff.view' },
    { to: '/admin/audit', label: 'Audit logs', icon: FileSearch, permission: 'audit.view' },
    { to: '/admin/settings', label: 'System settings', icon: Settings, permission: 'settings.view' },
  ] },
]

export function AdminLayout() {
  const { user, logout, hasPermission } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    setMobileOpen(false)
    setProfileOpen(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  const signOut = async () => {
    await logout()
    navigate('/login')
  }

  const visibleGroups = groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || hasPermission(item.permission)),
  })).filter((group) => group.items.length > 0)

  return (
    <div className="min-h-screen bg-cream">
      <ScrollMotion />
      <aside className={cn('fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col bg-[#08281b] text-white transition-transform duration-300 lg:translate-x-0', mobileOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-[76px] shrink-0 items-center justify-between border-b border-white/10 px-5">
          <BrandLogo to="/admin" variant="light" size="sm" />
          <button onClick={() => setMobileOpen(false)} className="grid h-8 w-8 place-items-center rounded-full text-white/60 lg:hidden"><X className="h-4 w-4" /></button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-3 py-5">
          {visibleGroups.map((group) => (
            <div key={group.label} className="mb-5">
              <p className="mb-2 px-3 text-[8.5px] font-bold uppercase tracking-[0.2em] text-white/30">{group.label}</p>
              <nav className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('group relative flex items-center gap-2.5 rounded-lg px-3 py-[9px] text-[11.5px] font-semibold text-white/55 transition hover:bg-white/[0.06] hover:text-white', isActive && 'bg-white/[0.09] text-white')}>
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-gold" />}
                        <item.icon className={cn('h-3.5 w-3.5 shrink-0', isActive ? 'text-gold' : 'text-white/40 group-hover:text-white/70')} />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>
            </div>
          ))}
        </div>

        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-gold/20 bg-gold/[0.06] px-3 py-2">
            <span className="h-1.5 w-1.5 rounded-full bg-gold" />
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-gold">Regulatory gate</p>
              <p className="text-[9.5px] text-white/40">Unapproved · live off</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 px-1">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-[10px] font-bold">{initials(user?.name)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold">{user?.name}</p>
              <p className="truncate text-[9px] text-white/40">{user?.role?.name}</p>
            </div>
            <button onClick={() => void signOut()} className="text-white/40 hover:text-white" aria-label="Sign out"><LogOut className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      </aside>

      {mobileOpen && <button className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-sm lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu" />}

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between gap-4 border-b bg-cream/92 px-4 backdrop-blur-xl sm:px-7 lg:h-[76px] lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border bg-paper lg:hidden" aria-label="Open menu"><Menu className="h-4 w-4" /></button>
            <div className="hidden lg:block"><AdminSearch /></div>
            <div className="lg:hidden"><BrandLogo to="/admin" size="sm" wordmark={false} /></div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge tone="gold" dot className="hidden xl:inline-flex">Simulation</Badge>
            <Link to="/admin/communications" className="grid h-9 w-9 place-items-center rounded-full border bg-paper text-muted hover:text-ink" aria-label="Notifications"><Bell className="h-4 w-4" /></Link>
            <div className="relative">
              <button onClick={() => setProfileOpen((v) => !v)} className="flex items-center gap-2 rounded-full border bg-paper py-1.5 pl-1.5 pr-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald text-[9px] font-bold text-white">{initials(user?.name)}</span>
                <ChevronDown className="h-3 w-3 text-muted" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 top-12 w-60 rounded-xl border bg-paper p-2 shadow-xl">
                  <div className="border-b px-3 pb-3 pt-2">
                    <p className="text-[12px] font-bold">{user?.name}</p>
                    <p className="text-[10px] text-muted">{user?.email}</p>
                    <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.12em] text-emerald">{user?.role?.name}</p>
                  </div>
                  <Link to="/admin/settings" className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] font-semibold hover:bg-cream"><Settings className="h-3.5 w-3.5" /> System settings</Link>
                  <button onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[11px] font-semibold text-danger hover:bg-danger/5"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-4 pb-20 pt-6 sm:px-7 lg:px-8 lg:pt-8">
          <Outlet />
        </main>
      </div>
      <AiAssistant />
    </div>
  )
}

function AdminSearch() {
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const navigate = useNavigate()
  const wrapper = useRef<HTMLDivElement>(null)

  const { data } = useQuery({
    queryKey: ['admin-search', query],
    enabled: query.trim().length > 1,
    queryFn: async () => (await api.get('/admin/search', { params: { q: query } })).data.data as {
      customers: Array<{ id: number; reference: string; first_name: string; last_name: string; kyc_status: string }>
      loans: Array<{ id: number; reference: string; status: string }>
      applications: Array<{ id: number; reference: string; status: string }>
    },
  })

  useEffect(() => {
    const handler = (event: MouseEvent) => { if (wrapper.current && !wrapper.current.contains(event.target as Node)) setFocused(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const go = (path: string) => {
    setFocused(false)
    setQuery('')
    navigate(path)
  }

  return (
    <div ref={wrapper} className="relative w-[330px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => setFocused(true)}
        placeholder="Search customers, loans, applications…"
        className="h-9 w-full rounded-full border bg-paper pl-9 pr-4 text-[11px] outline-none placeholder:text-muted/50 focus:border-emerald/40 focus:ring-2 focus:ring-emerald/5"
      />
      {focused && query.length > 1 && (
        <div className="absolute left-0 top-11 z-50 w-[430px] rounded-xl border bg-paper p-2 shadow-2xl">
          {!data && <p className="px-3 py-4 text-[11px] text-muted">Searching…</p>}
          {data?.customers.map((customer) => (
            <button key={`c-${customer.id}`} onClick={() => go(`/admin/customers/${customer.id}`)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-cream">
              <span><span className="text-[11px] font-semibold">{customer.first_name} {customer.last_name}</span><span className="ml-2 text-[9px] text-muted">{customer.reference}</span></span>
              <span className="text-[9px] text-muted">{titleCase(customer.kyc_status)}</span>
            </button>
          ))}
          {data?.loans.map((loan) => (
            <button key={`l-${loan.id}`} onClick={() => go(`/admin/loans/${loan.id}`)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-cream">
              <span className="text-[11px] font-semibold">{loan.reference}</span><span className="text-[9px] text-muted">Loan · {titleCase(loan.status)}</span>
            </button>
          ))}
          {data?.applications.map((application) => (
            <button key={`a-${application.id}`} onClick={() => go(`/admin/applications/${application.id}`)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-cream">
              <span className="text-[11px] font-semibold">{application.reference}</span><span className="text-[9px] text-muted">Application · {titleCase(application.status)}</span>
            </button>
          ))}
          {data && !data.customers.length && !data.loans.length && !data.applications.length && <p className="px-3 py-4 text-[11px] text-muted">No matches found.</p>}
        </div>
      )}
    </div>
  )
}

export function AdminAmount({ value }: { value: string | number }) {
  return <span className="font-semibold tabular-nums">{money(value)}</span>
}

export const adminNavGroups = groups
