import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Bell, ChevronLeft, CreditCard, FileText, Gem, HandCoins, House, Landmark, LifeBuoy, LogOut, PiggyBank,
  ReceiptText, ShieldCheck, UserRound, Wallet, X,
} from 'lucide-react'
import { BrandLogo } from '../components/BrandLogo'
import { Badge } from '../components/UI'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { cn, initials } from '../lib/format'
import { AiAssistant } from '../components/AiAssistant'

const tabs = [
  { to: '/portal', label: 'Home', icon: House, end: true },
  { to: '/portal/money', label: 'Money', icon: Wallet },
  { to: '/portal/loans', label: 'Loans', icon: HandCoins },
  { to: '/portal/savings', label: 'Savings', icon: PiggyBank },
  { to: '/portal/profile', label: 'Me', icon: UserRound },
]

const titles: Array<[RegExp, string, string]> = [
  [/^\/portal\/money/, 'Money', '/portal'],
  [/^\/portal\/fund/, 'Add money', '/portal'],
  [/^\/portal\/payouts/, 'Withdraw', '/portal'],
  [/^\/portal\/invest/, 'VIP Investment', '/portal'],
  [/^\/portal\/activity/, 'Transaction history', '/portal'],
  [/^\/portal\/bills/, 'Bills & top-ups', '/portal'],
  [/^\/portal\/cards/, 'Virtual cards', '/portal'],
  [/^\/portal\/ajo/, 'Ajo group savings', '/portal'],
  [/^\/portal\/daily-savings/, 'Daily savings', '/portal'],
  [/^\/portal\/applications\/new/, 'New application', '/portal/applications'],
  [/^\/portal\/applications\/[^/]+/, 'Application', '/portal/applications'],
  [/^\/portal\/applications/, 'Applications', '/portal'],
  [/^\/portal\/loans\/[^/]+/, 'Loan details', '/portal/loans'],
  [/^\/portal\/loans/, 'My loans', '/portal'],
  [/^\/portal\/repayments/, 'Repayments', '/portal'],
  [/^\/portal\/savings\/[^/]+/, 'Savings goal', '/portal/savings'],
  [/^\/portal\/savings/, 'Savings & goals', '/portal'],
  [/^\/portal\/kyc/, 'Identity & KYC', '/portal'],
  [/^\/portal\/support/, 'Support', '/portal'],
  [/^\/portal\/notifications/, 'Notifications', '/portal'],
  [/^\/portal\/profile/, 'Account', '/portal'],
]

const isTabRoot = (pathname: string) =>
  ['/portal', '/portal/money', '/portal/loans', '/portal/savings', '/portal/profile'].includes(pathname)

export function PortalLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  const { data: notifications } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await api.get('/notifications?unread=1&per_page=1')).data as { unread: number },
    refetchInterval: 60_000,
  })

  const unread = notifications?.unread ?? 0
  const root = isTabRoot(location.pathname)
  const titleMatch = titles.find(([pattern]) => pattern.test(location.pathname))
  const pageTitle = titleMatch?.[1] ?? 'Budget S'
  const backTo = titleMatch?.[2] ?? '/portal'

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    setMenuOpen(false)
  }, [location.pathname])

  const signOut = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-stage">
      <div className="app-shell">
        <header className="app-topbar">
          {root ? (
            <>
              <BrandLogo to="/portal" size="sm" wordmark={false} />
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-emerald">Budget Save</p>
                <p className="truncate text-[12px] font-semibold text-ink/70">Good to see you, {user?.name.split(' ')[0]}</p>
              </div>
            </>
          ) : (
            <>
              <button onClick={() => navigate(backTo)} className="app-icon-btn" aria-label="Go back"><ChevronLeft className="h-5 w-5" /></button>
              <p className="min-w-0 flex-1 truncate text-[15px] font-bold tracking-[-0.01em]">{pageTitle}</p>
            </>
          )}

          <Link to="/portal/notifications" className="app-icon-btn relative" aria-label="Notifications">
            <Bell className="h-[18px] w-[18px]" />
            {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-gold ring-2 ring-paper" />}
          </Link>
          <button onClick={() => setMenuOpen(true)} className="app-avatar" aria-label="Open account menu">{initials(user?.name)}</button>
        </header>

        <main className="app-main">
          <Outlet />
        </main>

        <nav className="app-tabbar" aria-label="Main navigation">
          {tabs.map((tab) => (
            <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => cn('app-tab', isActive && 'is-active')}>
              <tab.icon className="app-tab-icon" />
              <span>{tab.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <AiAssistant />

      {menuOpen && (
        <div className="fixed inset-0 z-[120] flex justify-center bg-ink/40 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) setMenuOpen(false) }}>
          <div className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-[520px] rounded-t-[28px] bg-paper p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-2xl animate-rise sm:bottom-auto sm:top-24 sm:rounded-[24px] sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <span className="app-avatar !h-11 !w-11 !text-[13px]">{initials(user?.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold">{user?.name}</p>
                <p className="truncate text-[10px] text-muted">{user?.customer?.reference ?? user?.email}</p>
              </div>
              <button onClick={() => setMenuOpen(false)} className="app-icon-btn" aria-label="Close menu"><X className="h-4 w-4" /></button>
            </div>
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-gold-soft/70 px-3 py-2 text-[10px] font-semibold text-[#715200]"><ShieldCheck className="h-3.5 w-3.5" /> Simulation environment · no real money moves</div>
            <div className="grid gap-1">
              {[
                { to: '/portal/invest', label: 'VIP Investment', icon: Gem },
                { to: '/portal/profile', label: 'Account & profile', icon: UserRound },
                { to: '/portal/activity', label: 'Transaction history', icon: ReceiptText },
                { to: '/portal/cards', label: 'Virtual cards', icon: CreditCard },
                { to: '/portal/ajo', label: 'Ajo group savings', icon: PiggyBank },
                { to: '/portal/daily-savings', label: 'Daily savings', icon: Landmark },
                { to: '/portal/kyc', label: 'Identity & KYC', icon: ShieldCheck },
                { to: '/portal/applications', label: 'Applications', icon: FileText },
                { to: '/portal/repayments', label: 'Repayments & receipts', icon: Landmark },
                { to: '/portal/support', label: 'Help & support', icon: LifeBuoy },
              ].map((item) => (
                <Link key={item.to} to={item.to} onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-[12.5px] font-semibold transition hover:bg-cream">
                  <item.icon className="h-4 w-4 text-emerald" /> {item.label}
                </Link>
              ))}
            </div>
            <div className="mt-3 border-t pt-3">
              <div className="mb-2 flex items-center justify-between px-3 text-[9px] text-muted"><Badge tone="neutral">Sandbox</Badge><Link to="/privacy" onClick={() => setMenuOpen(false)} className="hover:text-emerald">Privacy</Link></div>
              <button onClick={() => void signOut()} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[12.5px] font-semibold text-danger transition hover:bg-danger/5"><LogOut className="h-4 w-4" /> Sign out</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
