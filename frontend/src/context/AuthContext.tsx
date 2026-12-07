import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import axios from 'axios'
import { Capacitor, CapacitorCookies } from '@capacitor/core'
import { api, ensureCsrf } from '../lib/api'
import type { User } from '../types'

interface LoginResult {
  twoFactorRequired: boolean
  challengeToken?: string
  destination?: string
  debugCode?: string | null
}

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string, portal?: 'customer' | 'staff') => Promise<LoginResult>
  verifyTwoFactor: (challengeToken: string, code: string) => Promise<User>
  register: (payload: RegisterPayload) => Promise<{ user: User; debugCode?: string | null }>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  setUser: (user: User | null) => void
  hasPermission: (permission: string) => boolean
}

export interface RegisterPayload {
  first_name: string
  last_name: string
  email: string
  phone: string
  password: string
  password_confirmation: string
  terms: boolean
  privacy: boolean
  date_of_birth?: string
  gender?: string
  bvn?: string
  nin?: string
  selfie?: File | null
  declare_accurate?: boolean
  consent_identity?: boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const authVersion = useRef(0)

  const refresh = useCallback(async () => {
    const version = authVersion.current
    try {
      const response = await api.get('/auth/me')
      if (authVersion.current === version) setUser(response.data.user as User)
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined
      // A stale session check must never overwrite a newer login. Only an
      // explicit authentication failure ends the current session; a timeout
      // or offline request must not silently sign the customer out.
      if (authVersion.current === version) {
        setUser((current) => (status === 401 || status === 419 ? null : current))
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void ensureCsrf().catch(() => undefined).finally(() => { void refresh() })
  }, [refresh])

  const login = useCallback(async (email: string, password: string, portal: 'customer' | 'staff' = 'customer') => {
    await ensureCsrf()
    const response = await api.post(portal === 'staff' ? '/auth/staff/login' : '/auth/login', { email, password })
    if (response.status === 202 && response.data.two_factor_required) {
      return {
        twoFactorRequired: true,
        challengeToken: response.data.challenge_token as string,
        destination: response.data.destination as string,
        debugCode: response.data.debug_code as string | null,
      }
    }
    authVersion.current += 1
    setUser(response.data.user as User)
    await ensureCsrf().catch(() => undefined)
    return { twoFactorRequired: false }
  }, [])

  const verifyTwoFactor = useCallback(async (challengeToken: string, code: string) => {
    const response = await api.post('/auth/two-factor/verify', { challenge_token: challengeToken, code })
    const nextUser = response.data.user as User
    authVersion.current += 1
    setUser(nextUser)
    await ensureCsrf().catch(() => undefined)
    return nextUser
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    await ensureCsrf()
    const form = new FormData()
    const append = (key: string, value: unknown) => {
      if (value === undefined || value === null || value === '') return
      form.append(key, value instanceof Blob ? value : String(value))
    }
    append('first_name', payload.first_name)
    append('last_name', payload.last_name)
    append('email', payload.email)
    append('phone', payload.phone)
    append('password', payload.password)
    append('password_confirmation', payload.password_confirmation)
    append('date_of_birth', payload.date_of_birth)
    append('gender', payload.gender)
    append('bvn', payload.bvn)
    append('nin', payload.nin)
    if (payload.selfie) form.append('selfie', payload.selfie)
    if (payload.terms) form.append('terms', '1')
    if (payload.privacy) form.append('privacy', '1')
    if (payload.declare_accurate) form.append('declare_accurate', '1')
    if (payload.consent_identity) form.append('consent_identity', '1')
    const response = await api.post('/auth/register', form)
    authVersion.current += 1
    setUser(response.data.user as User)
    await ensureCsrf().catch(() => undefined)
    return { user: response.data.user as User, debugCode: response.data.debug_code as string | null }
  }, [])

  const logout = useCallback(async () => {
    authVersion.current += 1
    try {
      await ensureCsrf()
      await api.post('/auth/logout')
    } catch (error) {
      if (!axios.isAxiosError(error)) throw error
    } finally {
      // A server-side logout can fail while offline. Clear the native WebView
      // cookie jar as well so a later reconnect cannot silently restore the
      // session that the customer just ended.
      if (Capacitor.isNativePlatform()) {
        await CapacitorCookies.clearAllCookies().catch(() => undefined)
      }
      setUser(null)
    }
  }, [])

  const hasPermission = useCallback((permission: string) => user?.permissions?.includes(permission) ?? false, [user])

  const value = useMemo<AuthContextValue>(() => ({
    user, loading, login, verifyTwoFactor, register, logout, refresh, setUser, hasPermission,
  }), [user, loading, login, verifyTwoFactor, register, logout, refresh, hasPermission])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
