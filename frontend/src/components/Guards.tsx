import { Navigate, useLocation } from 'react-router-dom'
import { PageLoader } from './UI'
import { useAuth } from '../context/AuthContext'
import type { ReactNode } from 'react'

export function RequireAuth({ children, admin = false, customer = false }: { children: ReactNode; admin?: boolean; customer?: boolean }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <PageLoader label="Checking your session" />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (admin && !user.is_admin) return <Navigate to="/portal" replace />
  if (customer && !user.customer) return <Navigate to={user.is_admin ? '/admin' : '/'} replace />

  return <>{children}</>
}
