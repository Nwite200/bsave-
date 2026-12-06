import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Hammer, Sparkles } from 'lucide-react'
import { Badge, LinkButton } from '../components/UI'
import { BrandLogo } from '../components/BrandLogo'

export function PendingPage() {
  const location = useLocation()
  const area = location.pathname.startsWith('/admin') ? 'Administration workspace' : 'Customer workspace'
  const label = location.pathname.split('/').filter(Boolean).slice(-1)[0]?.replaceAll('-', ' ') ?? 'workspace'

  return (
    <div className="flex min-h-[60vh] items-center justify-center py-16">
      <div className="mx-auto max-w-xl text-center">
        <BrandLogo to={location.pathname.startsWith('/admin') ? '/admin' : '/portal'} size="lg" className="justify-center" />
        <div className="mt-8 flex justify-center"><Badge tone="gold" dot>Wiring the live data</Badge></div>
        <h1 className="display mt-5 text-[2.7rem] leading-none capitalize">{label}</h1>
        <p className="mt-4 text-[12px] leading-6 text-muted">{area} · This screen is being connected to the production API now. The preview updates automatically as the build continues.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <LinkButton to={location.pathname.startsWith('/admin') ? '/admin' : '/portal'} variant="dark"><ArrowRight className="h-3.5 w-3.5" /> Back to overview</LinkButton>
          <Link to="/" className="btn-outline">Public site</Link>
        </div>
        <div className="mt-8 inline-flex items-center gap-2 rounded-full border bg-paper px-4 py-2 text-[10px] font-semibold text-muted"><Sparkles className="h-3.5 w-3.5 text-gold" /> Real database · decimal-safe engine · audit ready <Hammer className="h-3.5 w-3.5" /></div>
      </div>
    </div>
  )
}
