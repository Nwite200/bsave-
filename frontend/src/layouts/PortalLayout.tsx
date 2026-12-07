import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Bell, ChevronDown, FileText, Landmark, LayoutDashboard, LifeBuoy, LogOut, Receipt,
  ShieldCheck, Sparkles, Target, UserRound, Wallet,
} from 'lucide-react'
import { BrandLogo } from '../components/BrandLogo'
import { Badge } from '../components/UI'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { cn, initials } from '../lib/format'
import { AiAssistant } from '../components/AiAssistant'
import { ScrollMotion } from '../components/ScrollMotion'

const items = [
  { to: '/portal', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/portal/money', label: 'Money', icon: Landmark },
  { to: '/portal/applications', label: 'Applications', icon: FileText },
  { to: '/portal/loans', label: 'My loans', icon: Wallet },
  { to: '/portal/repayments', label: 'Repayments', icon: Receipt },
  { to: '/portal/savings', label: 'Savings & Goals', icon: Target },
  { to: '/portal/kyc', label: 'Identity & KYC', icon: ShieldCheck },
  { to: '/portal/support', label: 'Support', icon: LifeBuoy },
  { to: '/portal/notifications', label: 'Notifications', icon: Bell },
  { to: '/portal/profile', label: 'Profile', icon: UserRound },
]

export function PortalLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [profileOpen, setProfileOpen] = useState(false)

  const { data: notifications } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await api.get('/notifications?unread=1&per_page=1')).data as { unread: number },
    refetchInterval: 60_000,
  })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  const signOut = async () => {
    await logout()
    navigate('/')
  }

  return (
    <div className="min-h-screen bg-cream">
      <ScrollMotion />
      <div className="fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r bg-paper lg:flex lg:flex-col">
        <div className="flex h-[78px] items-center border-b px-6"><BrandLogo to="/portal" size="sm" /></div>
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <p className="mb-3 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-muted/70">Customer workspace</p>
          <nav className="space-y-1">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[12px] font-semibold text-muted transition hover:bg-cream hover:text-ink', isActive && 'bg-emerald-soft/80 text-emerald-deep')}>
                <item.icon className="h-4 w-4" />
                <span className="flex-1">{item.label}</span>
                {item.to === '/portal/notifications' && (notifications?.unread ?? 0) > 0 && <span className="rounded-full bg-gold px-1.5 py-0.5 text-[9px] font-bold text-ink">{notifications?.unread}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="mt-8 rounded-xl border border-emerald/15 bg-emerald-soft/50 p-4">
            <div className="flex items-center gap-2 text-emerald"><Sparkles className="h-4 w-4" /><p className="text-[11px] font-bold">Ask the assistant</p></div>
            <p className="mt-1.5 text-[10.5px] leading-4 text-muted">Voice or text. Private, role-scoped and no paid AI API.</p>
          </div>
        </div>
        <div className="border-t p-4">
          <div className="mb-3 flex items-center gap-2 text-[9.5px] font-semibold text-muted"><span className="h-1.5 w-1.5 rounded-full bg-gold" /> Simulation mode</div>
          <button onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[11px] font-semibold text-muted transition hover:bg-cream hover:text-danger"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
        </div>
      </div>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b bg-cream/92 px-4 backdrop-blur-xl sm:px-7 lg:h-[78px]">
          <div className="lg:hidden"><BrandLogo to="/portal" size="sm" /></div>
          <div className="hidden items-center gap-3 lg:flex">
            <Badge tone="gold" dot>Simulation workspace</Badge>
            <span className="text-[11px] text-muted">Live disbursement disabled</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/portal/notifications" className="relative grid h-9 w-9 place-items-center rounded-full border bg-paper text-muted transition hover:text-ink" aria-label="Notifications">
              <Bell className="h-4 w-4" />
              {(notifications?.unread ?? 0) > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-gold ring-2 ring-paper" />}
            </Link>
            <div className="relative">
              <button onClick={() => setProfileOpen((v) => !v)} className="flex items-center gap-2 rounded-full border bg-paper py-1.5 pl-1.5 pr-3 text-left">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald text-[10px] font-bold text-white">{initials(user?.name)}</span>
                <span className="hidden text-[11px] font-semibold sm:block">{user?.name}</span>
                <ChevronDown className="h-3 w-3 text-muted" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 top-12 w-52 rounded-xl border bg-paper p-2 shadow-xl">
                  <p className="px-3 py-2 text-[10px] text-muted">{user?.customer?.reference}</p>
                  <Link to="/portal/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[11.5px] font-semibold hover:bg-cream"><UserRound className="h-3.5 w-3.5" /> Profile</Link>
                  <Link to="/portal/kyc" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[11.5px] font-semibold hover:bg-cream"><ShieldCheck className="h-3.5 w-3.5" /> KYC status</Link>
                  <button onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[11.5px] font-semibold text-danger hover:bg-danger/5"><LogOut className="h-3.5 w-3.5" /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1180px] px-4 pb-28 pt-6 sm:px-7 lg:pb-12 lg:pt-8">
          <Outlet />
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-paper/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden">
        {items.slice(0, 5).map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('flex flex-col items-center gap-1 rounded-lg py-1.5 text-[9px] font-semibold text-muted', isActive && 'text-emerald')}>
            <item.icon className="h-4 w-4" /> {item.label.replace('Savings & Goals', 'Goals')}
          </NavLink>
        ))}
      </nav>
      <AiAssistant />
    </div>
  )
}
