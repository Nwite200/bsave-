import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SplashScreen } from '@capacitor/splash-screen'
import { Preferences } from '@capacitor/preferences'
import { BiometricAuth, BiometryType } from '@aparajita/capacitor-biometric-auth'
import { ArrowRight, Fingerprint, LockKeyhole, LogOut, ShieldCheck, Sparkles, Wallet, WifiOff } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { BrandLogo } from '../BrandLogo'
import { Button } from '../UI'

const LOCK_KEY = 'bs_native_biometric_lock'
const ONBOARD_KEY = 'bs_native_onboarded'

const ONBOARDING = [
  {
    icon: Wallet,
    eyebrow: 'One clear view',
    title: 'Your money, planned ahead.',
    body: 'Apply for a loan, follow every repayment and build a savings goal without losing sight of what comes next.',
  },
  {
    icon: ShieldCheck,
    eyebrow: 'Protected by design',
    title: 'Your identity stays yours.',
    body: 'Session-protected access, consented data use and an optional fingerprint or face lock for this phone.',
  },
  {
    icon: Sparkles,
    eyebrow: 'Meet Sandra',
    title: 'A guide who knows your page.',
    body: 'Ask Sandra about repayments, eligibility or savings. She can explain and prepare, but never approves or moves money.',
  },
]

/** Native Android bridge: splash, onboarding, back button, deep links, offline state and biometric app lock. */
export function NativeExperience() {
  const native = Capacitor.isNativePlatform()
  const previewOnboarding = import.meta.env.DEV
    && typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('native-preview') === 'onboarding'
  const { user, loading, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false)
  const [locked, setLocked] = useState(false)
  const [lockBusy, setLockBusy] = useState(false)
  const [lockSupported, setLockSupported] = useState(false)
  const [lockError, setLockError] = useState('')
  const [onboarded, setOnboarded] = useState<boolean | null>(null)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const launched = useRef(false)
  const prompted = useRef(false)
  const lockChecked = useRef(false)

  const finishOnboarding = useCallback(async (next = '/login?native=1') => {
    await Preferences.set({ key: ONBOARD_KEY, value: '1' }).catch(() => undefined)
    setOnboarded(true)
    setShowOnboarding(false)
    navigate(next, { replace: true })
  }, [navigate])

  const unlock = useCallback(async () => {
    setLockBusy(true)
    setLockError('')
    try {
      await BiometricAuth.authenticate({
        reason: 'Unlock your Budget S account',
        androidTitle: 'Unlock Budget S',
        androidSubtitle: 'Use your fingerprint or face to continue',
        cancelTitle: 'Sign out',
        allowDeviceCredential: true,
        androidBiometryStrength: 0,
      })
      setLocked(false)
      prompted.current = false
    } catch {
      setLockError('Biometric unlock was not completed. Try again or sign out.')
    } finally {
      setLockBusy(false)
    }
  }, [])

  const signOut = useCallback(async () => {
    await logout()
    prompted.current = false
    setLocked(false)
    navigate('/login?native=1', { replace: true })
  }, [logout, navigate])

  useEffect(() => {
    if (!native) return
    void StatusBar.setStyle({ style: Style.Light })
    void StatusBar.setBackgroundColor({ color: '#F7F9F7' })
    // The native splash yields quickly to the branded animated launch screen.
    // `launchAutoHide` is a safety net if the web layer never boots.
    const hide = window.setTimeout(() => { void SplashScreen.hide() }, 460)
    return () => window.clearTimeout(hide)
  }, [native])

  useEffect(() => {
    if (!native) return
    const onBack = ({ canGoBack }: { canGoBack: boolean }) => {
      if (showOnboarding) {
        void finishOnboarding()
        return
      }
      if (window.location.pathname === '/' || window.location.pathname === '/login' || window.location.pathname === '/staff/login') {
        void CapacitorApp.exitApp()
      } else if (canGoBack) {
        window.history.back()
      } else {
        navigate('/')
      }
    }
    const backHandle = CapacitorApp.addListener('backButton', onBack)
    const urlHandle = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      try {
        const parsed = new URL(url)
        const path = `${parsed.pathname || '/'}${parsed.search}${parsed.hash}`
        if (!path.startsWith('/')) return
        if (showOnboarding) {
          void finishOnboarding(path)
        } else if (path !== '/') {
          navigate(path)
        }
      } catch {
        // Ignore malformed external links.
      }
    })
    return () => {
      void backHandle.then((handle) => handle.remove())
      void urlHandle.then((handle) => handle.remove())
    }
  }, [native, navigate, showOnboarding, finishOnboarding])

  useEffect(() => {
    if (!native) return
    const online = () => setOffline(false)
    const offlineHandler = () => setOffline(true)
    window.addEventListener('online', online)
    window.addEventListener('offline', offlineHandler)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offlineHandler)
    }
  }, [native])

  useEffect(() => {
    if (!native) return
    let cancelled = false
    void (async () => {
      const stored = await Preferences.get({ key: ONBOARD_KEY }).catch(() => null)
      if (cancelled) return
      setOnboarded(stored?.value === '1')
    })()
    return () => { cancelled = true }
  }, [native])

  useEffect(() => {
    if (!native || loading || launched.current || onboarded === null) return
    launched.current = true
    if (location.pathname !== '/') return
    if (user) {
      navigate(user.is_admin ? '/admin' : '/portal', { replace: true })
    } else if (!onboarded) {
      setShowOnboarding(true)
    } else {
      navigate('/login?native=1', { replace: true })
    }
  }, [native, loading, user, onboarded, location.pathname, navigate])

  useEffect(() => {
    if (!native || loading || lockChecked.current) return
    lockChecked.current = true
    let cancelled = false
    void (async () => {
      const check = await BiometricAuth.checkBiometry().catch(() => null)
      if (cancelled) return
      setLockSupported(Boolean(check?.isAvailable && check.biometryType !== BiometryType.none))
      const stored = await Preferences.get({ key: LOCK_KEY }).catch(() => null)
      if (!cancelled && stored?.value === '1' && check?.isAvailable && user) setLocked(true)
    })()
    return () => { cancelled = true }
  }, [native, loading, user])

  useEffect(() => {
    if (!native || !locked || prompted.current || lockBusy) return
    prompted.current = true
    void unlock()
  }, [locked, native, lockBusy, unlock])

  if (previewOnboarding && !native) {
    return <NativeOnboarding onDone={() => window.location.assign('/login?nointro=1')} />
  }

  if (!native) return null

  return (
    <>
      {offline && (
        <div className="fixed inset-x-0 top-0 z-[310] flex items-center justify-center gap-2 bg-[#8a4b00] px-4 pb-2 pt-[calc(env(safe-area-inset-top,0px)+8px)] text-center text-[10px] font-semibold text-white" role="status" aria-live="polite">
          <WifiOff className="h-3.5 w-3.5" /> You are offline. Budget S will retry when the connection returns.
        </div>
      )}

      {showOnboarding && <NativeOnboarding onDone={() => void finishOnboarding()} />}

      {locked && (
        <div className="fixed inset-0 z-[305] grid place-items-center bg-cream/97 p-5 backdrop-blur-xl">
          <div className="w-full max-w-sm rounded-[1.6rem] border bg-paper p-7 text-center shadow-2xl">
            <BrandLogo to="/login" size="lg" className="justify-center" />
            <span className="mx-auto mt-6 grid h-12 w-12 place-items-center rounded-full bg-emerald-soft text-emerald"><LockKeyhole className="h-5 w-5" /></span>
            <h2 className="display mt-4 text-[1.8rem] leading-none">Unlock Budget S</h2>
            <p className="mt-2 text-[10.5px] leading-5 text-muted">Use the biometric or device credential already protecting this phone. Your session remains stored in a secure HttpOnly cookie.</p>
            {lockSupported ? (
              <Button onClick={() => void unlock()} disabled={lockBusy} className="mt-5 w-full"><Fingerprint className="h-4 w-4" /> {lockBusy ? 'Waiting for device…' : 'Unlock with biometrics'}</Button>
            ) : <p className="mt-4 text-[10px] text-muted">Biometrics are not available on this device.</p>}
            {lockError && <p className="mt-2 text-[10px] text-danger">{lockError}</p>}
            <button onClick={() => void signOut()} className="mt-4 inline-flex items-center gap-1 text-[10px] font-semibold text-muted"><LogOut className="h-3 w-3" /> Sign out instead</button>
          </div>
        </div>
      )}
    </>
  )
}

function NativeOnboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0)
  const slide = ONBOARDING[index]
  const Icon = slide.icon
  const last = index === ONBOARDING.length - 1

  return (
    <div className="fixed inset-0 z-[290] flex flex-col bg-cream" role="dialog" aria-modal="true" aria-labelledby="native-onboarding-title">
      <div className="flex items-center justify-between px-5 pb-2 pt-[calc(env(safe-area-inset-top,0px)+18px)]">
        <img src="/brand/budget-save-logo.png" alt="Budget Save" className="h-8 w-auto mix-blend-multiply" draggable={false} />
        <button onClick={onDone} className="rounded-full px-3 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Skip</button>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col justify-center overflow-hidden px-6">
        <div className="pointer-events-none absolute -right-24 top-6 h-64 w-64 rounded-full bg-emerald/10 blur-2xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-20 bottom-0 h-56 w-56 rounded-full bg-gold/10 blur-2xl" aria-hidden="true" />
        <div className="relative">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald text-white shadow-lg shadow-emerald/20"><Icon className="h-6 w-6" /></span>
          <p className="mt-6 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">{slide.eyebrow}</p>
          <h1 id="native-onboarding-title" className="display mt-3 max-w-[12ch] text-[2.4rem] leading-[0.98] tracking-[-0.04em]">{slide.title}</h1>
          <p className="mt-4 max-w-[34ch] text-[11.5px] leading-6 text-muted">{slide.body}</p>
        </div>
      </div>

      <div className="px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
        <div className="mb-5 flex items-center gap-1.5" aria-label={`Step ${index + 1} of ${ONBOARDING.length}`}>
          {ONBOARDING.map((item, i) => (
            <span key={item.eyebrow} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-7 bg-emerald' : 'w-1.5 bg-line'}`} />
          ))}
        </div>
        <Button
          onClick={() => last ? onDone() : setIndex((value) => value + 1)}
          className="w-full"
          size="lg"
        >
          {last ? 'Get started' : 'Next'} <ArrowRight className="h-4 w-4" />
        </Button>
        <p className="mt-3 text-center text-[9px] leading-4 text-muted">Loans are subject to affordability checks and approval. No money moves without your authorisation.</p>
      </div>
    </div>
  )
}

export function NativeAppLockSettings() {
  const native = Capacitor.isNativePlatform()
  const [supported, setSupported] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!native) return
    void (async () => {
      const check = await BiometricAuth.checkBiometry().catch(() => null)
      setSupported(Boolean(check?.isAvailable))
      const stored = await Preferences.get({ key: LOCK_KEY }).catch(() => null)
      setEnabled(stored?.value === '1')
    })()
  }, [native])

  if (!native) return null

  const toggle = async () => {
    setBusy(true)
    try {
      if (!enabled) {
        await BiometricAuth.authenticate({ reason: 'Enable Budget S biometric app lock', androidTitle: 'Enable app lock', androidSubtitle: 'Confirm your biometrics', allowDeviceCredential: true })
        await Preferences.set({ key: LOCK_KEY, value: '1' })
        setEnabled(true)
      } else {
        await Preferences.remove({ key: LOCK_KEY })
        setEnabled(false)
      }
    } catch {
      // The native prompt was cancelled; preserve the previous setting.
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 rounded-xl border bg-cream/40 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div><p className="flex items-center gap-2 text-[10.5px] font-bold"><Fingerprint className="h-3.5 w-3.5 text-emerald" /> Biometric app lock</p><p className="mt-1 text-[8.5px] leading-4 text-muted">Require fingerprint or face unlock when reopening the Android app.</p></div>
        <button onClick={() => void toggle()} disabled={busy || !supported} className={`relative h-6 w-11 shrink-0 rounded-full transition ${enabled ? 'bg-emerald' : 'bg-line'} disabled:opacity-40`} aria-label="Toggle biometric app lock" aria-pressed={enabled}>
          <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${enabled ? 'left-6' : 'left-1'}`} />
        </button>
      </div>
      {!supported && <p className="mt-2 text-[8.5px] text-muted">No enrolled biometric authentication is available on this device.</p>}
    </div>
  )
}
