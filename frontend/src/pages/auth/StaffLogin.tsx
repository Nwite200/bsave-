import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { BrandLogo } from '../../components/BrandLogo'
import { Badge, Callout, Field, Spinner } from '../../components/UI'
import { BiometricLoginButton } from '../../components/BiometricLoginButton'
import { useAuth } from '../../context/AuthContext'
import { api, apiErrorMessage, ensureCsrf } from '../../lib/api'
import { useToast } from '../../context/ToastContext'

export function StaffLoginPage() {
  const { setUser, verifyTwoFactor, user } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [challenge, setChallenge] = useState<{ token: string; destination?: string; debugCode?: string | null } | null>(null)
  const [code, setCode] = useState('')

  useEffect(() => {
    if (user?.is_admin) navigate(params.get('next') ?? '/admin', { replace: true })
  }, [user, navigate, params])

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await ensureCsrf()
      const response = await api.post('/auth/staff/login', { email, password })
      if (response.status === 202 && response.data.two_factor_required) {
        setChallenge({ token: response.data.challenge_token as string, destination: response.data.destination as string, debugCode: response.data.debug_code as string | null })
        push(`A staff sign-in code was sent to ${response.data.destination}.`, 'info')
      } else {
        setUser(response.data.user)
        await ensureCsrf().catch(() => undefined)
        push('Staff session established.', 'success')
        navigate(params.get('next') ?? '/admin', { replace: true })
      }
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const submitCode = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await verifyTwoFactor(challenge?.token ?? '', code)
      push('Staff verification complete.', 'success')
      navigate(params.get('next') ?? '/admin', { replace: true })
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-[#061f14] text-white">
      <div className="grid min-h-screen lg:grid-cols-[1.02fr_.98fr]">
        <aside className="relative hidden overflow-hidden p-10 lg:flex lg:flex-col lg:justify-between">
          <div className="absolute inset-0 paper-grid opacity-[0.14]" />
          <div className="absolute -left-24 bottom-0 h-[520px] w-[520px] rounded-full bg-emerald/25 blur-3xl" />
          <div className="absolute right-10 top-16 h-60 w-60 rounded-full border border-gold/15" />
          <div className="relative"><BrandLogo to="/" variant="light" size="lg" full /></div>
          <div className="relative max-w-lg">
            <div className="mb-5 flex items-center gap-3 text-[9px] font-bold uppercase tracking-[0.22em] text-gold"><span className="h-px w-9 bg-gold/70" /> Authorised personnel only</div>
            <h1 className="display text-[3.5rem] leading-[0.9]">Operate with<br /><span className="italic text-gold">precision.</span></h1>
            <p className="mt-5 max-w-md text-[12px] leading-6 text-white/45">The staff command centre is separate from the customer portal. Access is role-based, multi-factor ready, biometric-enabled and fully audit logged.</p>
            <div className="mt-8 grid max-w-md grid-cols-2 gap-2">
              {[['STAFF ONLY', 'No public registration'], ['WEBAUTHN', 'Fingerprint / Face ID'], ['MFA READY', 'Email challenge'], ['AUDITED', 'Actor + IP trail']].map(([title, copy]) => <div key={title} className="rounded-lg border border-white/10 bg-white/[0.03] p-3"><p className="font-mono text-[8px] tracking-[0.14em] text-gold">{title}</p><p className="mt-1 text-[9px] text-white/40">{copy}</p></div>)}
            </div>
          </div>
          <div className="relative flex items-center gap-2 text-[9px] text-white/30"><span className="h-1.5 w-1.5 rounded-full bg-gold" /> Budget Save · Staff access gateway</div>
        </aside>

        <main className="flex flex-col bg-cream text-ink">
          <div className="flex items-center justify-between border-b border-line px-5 py-4 lg:hidden"><BrandLogo to="/" size="sm" /><Link to="/login" className="text-[10px] font-semibold text-muted">Customer sign-in</Link></div>
          <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
            <div className="w-full max-w-[420px] animate-rise">
              <div className="mb-4 flex items-center gap-2"><Badge tone="gold" dot>Staff access gateway</Badge><Badge tone="neutral">Restricted</Badge></div>
              <p className="eyebrow">Command centre</p>
              <h2 className="display mt-3 text-[2.6rem] leading-none">{challenge ? 'Verify staff session.' : 'Staff sign in.'}</h2>
              <p className="mt-3 text-[11.5px] leading-6 text-muted">{challenge ? `Enter the code sent to ${challenge.destination ?? 'your registered staff email'}.` : 'Use your staff email. Customer accounts must use the customer sign-in.'}</p>

              {challenge ? (
                <form onSubmit={submitCode} className="mt-7 space-y-4">
                  <Field label="Verification code"><input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className="input text-center text-[22px] tracking-[0.45em]" placeholder="000000" required /></Field>
                  {import.meta.env.DEV && challenge.debugCode && <Callout tone="info" title="Local development code">Use <strong>{challenge.debugCode}</strong>.</Callout>}
                  {error && <p className="text-[11px] text-danger">{error}</p>}
                  <button className="btn-dark min-h-12 w-full" disabled={busy || code.length !== 6}>{busy ? <><Spinner /> Verifying…</> : 'Verify and open command centre'}</button>
                  <button type="button" onClick={() => { setChallenge(null); setCode('') }} className="w-full text-[10px] font-semibold text-muted">Use a different staff account</button>
                </form>
              ) : (
                <form onSubmit={submit} className="mt-7 space-y-4">
                  <Field label="Staff email"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="username" className="input" placeholder="name@budgets.ng" /></Field>
                  <Field label="Password">
                    <div className="relative">
                      <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" className="input pr-11" placeholder="Staff password" aria-label="Staff password" />
                      <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-0 top-0 grid h-full w-11 place-items-center text-muted" aria-label="Toggle password visibility">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                    </div>
                  </Field>
                  {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[11px] text-danger">{error}</p>}
                  <button className="btn-dark min-h-12 w-full" disabled={busy}>{busy ? <><Spinner /> Authenticating…</> : <>Enter command centre <ArrowRight className="h-3.5 w-3.5" /></>}</button>
                  <div className="relative py-1 text-center"><span className="relative z-10 bg-cream px-3 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted">or secure device</span><span className="absolute left-0 top-1/2 h-px w-full bg-line" /></div>
                  <BiometricLoginButton email={email} portal="staff" destination="/admin" />
                  <div className="flex items-center justify-between pt-2 text-[9px] text-muted"><span className="flex items-center gap-1"><LockKeyhole className="h-3 w-3" /> Session protected</span><Link to="/login" className="font-semibold text-emerald">Customer sign-in</Link></div>
                  <p className="text-center text-[8.5px] leading-4 text-muted">Unauthorised access to staff systems is prohibited and monitored. Staff accounts cannot be created from this page.</p>
                </form>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
