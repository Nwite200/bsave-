import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Camera, Eye, EyeOff, KeyRound, LockKeyhole, ScanFace, ShieldCheck } from 'lucide-react'
import { BrandLogo } from '../../components/BrandLogo'
import { Badge, Callout, Field, Spinner } from '../../components/UI'
import { BiometricLoginButton } from '../../components/BiometricLoginButton'
import { useAuth, type RegisterPayload } from '../../context/AuthContext'
import { usePublicConfig } from '../../hooks/usePublicConfig'
import { apiErrorMessage } from '../../lib/api'
import { useToast } from '../../context/ToastContext'

function AuthShell({ children, title, eyebrow, copy }: { children: React.ReactNode; title: string; eyebrow: string; copy: string }) {
  return (
    <div className="grid min-h-[calc(100vh-0px)] bg-cream lg:grid-cols-[.92fr_1.08fr]">
      <aside className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 paper-grid opacity-20" />
        <div className="absolute -left-32 bottom-10 h-96 w-96 rounded-full bg-emerald/25 blur-3xl" />
        <div className="relative"><BrandLogo to="/" variant="light" size="lg" full /></div>
        <div className="relative max-w-md">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold">A financial operating system</p>
          <h2 className="display mt-5 text-[3.4rem] leading-[0.92]">Clarity is<br /><span className="italic text-gold">a feature.</span></h2>
          <p className="mt-5 text-[12.5px] leading-6 text-white/50">See the full cost. Understand the schedule. Keep control of your identity. Budget S Bank is built to make every financial decision legible.</p>
          <div className="mt-9 grid grid-cols-2 gap-3">
            {[['Double-entry', 'Ledger-balanced records'], ['Maker-checker', 'Independent approvals'], ['Private KYC', 'Restricted document access'], ['Audit trail', 'Every sensitive action']].map(([title, copy]) => <div key={title} className="rounded-lg border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-bold text-gold">{title}</p><p className="mt-1 text-[9px] text-white/40">{copy}</p></div>)}
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-[9px] text-white/30"><span className="h-1.5 w-1.5 rounded-full bg-gold" /> Simulation environment · live lending disabled</div>
      </aside>

      <main className="flex flex-col">
        <div className="flex items-center justify-between border-b px-5 py-4 lg:hidden"><BrandLogo to="/" size="sm" /><Link to="/" className="inline-flex min-h-11 items-center text-[11px] font-semibold text-muted">Back home</Link></div>
        <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-10">
          <div className="w-full max-w-[440px] animate-rise">
            <div className="mb-8 lg:hidden"><Badge tone="gold" dot>Simulation environment</Badge></div>
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="display mt-3 text-[2.5rem] leading-none">{title}</h1>
            <p className="mt-3 text-[12px] leading-6 text-muted">{copy}</p>
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </main>
    </div>
  )
}

export function LoginPage() {
  const { login, verifyTwoFactor, user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [challenge, setChallenge] = useState<{ token: string; destination?: string; debugCode?: string | null } | null>(null)
  const [code, setCode] = useState('')

  const destination = (isAdmin: boolean) => params.get('next') ?? (isAdmin ? '/admin' : '/portal')

  useEffect(() => {
    if (user && !challenge) navigate(destination(user.is_admin), { replace: true })
  }, [user, challenge])

  if (user && !challenge) return null

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const result = await login(email, password)
      if (result.twoFactorRequired) {
        setChallenge({ token: result.challengeToken ?? '', destination: result.destination, debugCode: result.debugCode })
        toast(`A sign-in code was sent to ${result.destination}.`, 'info')
      } else {
        toast('Welcome back.', 'success')
        const stored = await import('../../lib/api').then(({ api }) => api.get('/auth/me'))
        navigate(destination(Boolean(stored.data.user.is_admin)), { replace: true })
      }
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const submitCode = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const next = await verifyTwoFactor(challenge?.token ?? '', code)
      toast('Verification complete.', 'success')
      navigate(destination(next.is_admin), { replace: true })
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <AuthShell eyebrow={challenge ? 'Two-factor verification' : 'Welcome back'} title={challenge ? 'One more step.' : 'Sign in.'} copy={challenge ? `Enter the 10-minute code sent to ${challenge.destination ?? 'your registered destination'}.` : 'Access your applications, repayment schedule, identity vault and savings plan.'}>
      {challenge ? (
        <form onSubmit={submitCode} className="space-y-4">
          <div className="grid place-items-center rounded-xl border bg-paper py-8"><KeyRound className="h-7 w-7 text-emerald" /></div>
          <Field label="Verification code"><input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className="input text-center text-[22px] tracking-[0.5em]" placeholder="000000" required /></Field>
          {import.meta.env.DEV && challenge.debugCode && <Callout tone="info" title="Local development code">Use <span className="font-bold">{challenge.debugCode}</span>. This is only shown when the app runs locally.</Callout>}
          {error && <p className="text-[11px] text-danger">{error}</p>}
          <button className="btn-dark min-h-12 w-full" disabled={busy || code.length !== 6}>{busy ? <><Spinner /> Verifying…</> : 'Verify and continue'}</button>
          <button type="button" onClick={() => setChallenge(null)} className="w-full text-center text-[10.5px] font-semibold text-muted">Use a different account</button>
        </form>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email address"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" className="input" placeholder="you@example.com" /></Field>
          <Field label="Password">
            <div className="relative">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" className="input pr-11" placeholder="Your password" aria-label="Password" />
              <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-0 top-0 grid h-full w-11 place-items-center text-muted hover:text-ink" aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
            </div>
          </Field>
          <div className="flex items-center justify-between"><label className="flex items-center gap-2 text-[10.5px] text-muted"><input type="checkbox" className="accent-emerald" /> Keep me signed in</label><Link to="/forgot-password" className="inline-flex min-h-11 items-center text-[10.5px] font-semibold text-emerald">Forgot password?</Link></div>
          {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[11px] text-danger">{error}</p>}
          <button className="btn-dark min-h-12 w-full" disabled={busy}>{busy ? <><Spinner /> Signing in…</> : <>Sign in <ArrowRight className="h-3.5 w-3.5" /></>}</button>
          <BiometricLoginButton email={email} portal="customer" />
          <div className="relative py-2 text-center"><span className="relative z-10 bg-cream px-3 text-[9px] uppercase tracking-[0.12em] text-muted">New to Budget S Bank?</span><span className="absolute left-0 top-1/2 h-px w-full bg-line" /></div>
          <Link to="/register" className="btn-outline w-full">Create an account</Link>
          <div className="flex items-center justify-center gap-2 pt-2 text-[9px] text-muted"><LockKeyhole className="h-3 w-3" /> Session-protected · CSRF shielded · rate limited</div>
          <div className="text-center text-[9.5px] text-muted">Staff member? <Link to="/staff/login" className="inline-flex min-h-11 items-center font-semibold text-emerald">Use the staff sign-in</Link></div>
        </form>
      )}
    </AuthShell>
  )
}

export function RegisterPage() {
  const { register, user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { data: config } = usePublicConfig()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState<RegisterPayload>({
    first_name: '', last_name: '', email: '', phone: '', password: '', password_confirmation: '',
    terms: false, privacy: false, date_of_birth: '', gender: '', bvn: '', nin: '',
    selfie: null, declare_accurate: false, consent_identity: false,
  })
  const [debug, setDebug] = useState<string | null>(null)

  useEffect(() => { if (user) navigate('/portal', { replace: true }) }, [user])
  if (user) return null

  const update = <K extends keyof RegisterPayload>(key: K, value: RegisterPayload[K]) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const result = await register(form)
      setDebug(result.debugCode ?? null)
      toast('Account created. Welcome to Budget S Bank.', 'success')
      navigate('/portal/kyc', { replace: true })
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <AuthShell eyebrow="Open an account" title="Start with a clear view." copy="Create your customer profile. It takes a few minutes; KYC can be completed before or after your first application.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name"><input value={form.first_name} onChange={(e) => update('first_name', e.target.value)} className="input" required autoComplete="given-name" /></Field>
          <Field label="Last name"><input value={form.last_name} onChange={(e) => update('last_name', e.target.value)} className="input" required autoComplete="family-name" /></Field>
        </div>
        <Field label="Email address"><input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} className="input" required autoComplete="email" placeholder="you@example.com" /></Field>
        <Field label="Nigerian mobile number" hint="Format: 0803 000 0000 or +234…"><input value={form.phone} onChange={(e) => update('phone', e.target.value)} className="input" required autoComplete="tel" placeholder="0803 000 0000" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" hint="At least 10 characters"><input type="password" value={form.password} onChange={(e) => update('password', e.target.value)} className="input" required minLength={10} autoComplete="new-password" /></Field>
          <Field label="Confirm password"><input type="password" value={form.password_confirmation} onChange={(e) => update('password_confirmation', e.target.value)} className="input" required autoComplete="new-password" /></Field>
        </div>

        <div className="rounded-xl border bg-paper p-4">
          <div className="mb-3 flex items-center gap-2"><ScanFace className="h-4 w-4 text-emerald" /><p className="text-[10px] font-bold uppercase tracking-[0.12em]">Identity verification</p><Badge tone="gold">Sandbox</Badge></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date of birth"><input type="date" value={form.date_of_birth} onChange={(e) => update('date_of_birth', e.target.value)} className="input" required max={new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().slice(0, 10)} /></Field>
            <Field label="Gender"><select value={form.gender} onChange={(e) => update('gender', e.target.value)} className="input" required><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></Field>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="BVN" hint="11 digits · only last 4 stored"><input value={form.bvn} onChange={(e) => update('bvn', e.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" className="input" required placeholder="22123456789" /></Field>
            <Field label="NIN" hint="11 digits · only last 4 stored"><input value={form.nin} onChange={(e) => update('nin', e.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" className="input" required placeholder="12345678901" /></Field>
          </div>
          <div className="mt-3">
            <Field label="Face capture / selfie" hint="Use your camera or upload a clear JPG/PNG. Stored privately.">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed bg-cream/40 px-3 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-soft text-emerald"><Camera className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[10.5px] font-semibold">{form.selfie ? form.selfie.name : 'Take or choose a selfie'}</span><span className="block text-[8.5px] text-muted">JPG or PNG · max 5 MB</span></span>
                <input type="file" accept="image/*" capture="user" required className="sr-only" onChange={(e) => update('selfie', e.target.files?.[0] ?? null)} />
              </label>
            </Field>
          </div>
          <div className="mt-3 space-y-2 rounded-lg border bg-cream/50 p-3 text-[9.5px] leading-4 text-muted">
            <label className="flex items-start gap-2"><input type="checkbox" checked={form.declare_accurate} onChange={(e) => update('declare_accurate', e.target.checked)} className="mt-0.5 accent-emerald" required /> I declare that the BVN, NIN and face capture belong to me and are accurate.</label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={form.consent_identity} onChange={(e) => update('consent_identity', e.target.checked)} className="mt-0.5 accent-emerald" required /> I consent to identity verification and manual review. No live BVN/NIN lookup is performed in this sandbox.</label>
          </div>
        </div>
        <div className="space-y-2.5 rounded-xl border bg-paper p-3.5">
          <label className="flex items-start gap-2.5 text-[10.5px] leading-5 text-muted"><input type="checkbox" checked={form.terms} onChange={(e) => update('terms', e.target.checked)} className="mt-1 accent-emerald" required /> I accept the <Link to="/terms" className="font-semibold text-emerald underline">terms and conditions</Link> and understand that this is a simulation environment.</label>
          <label className="flex items-start gap-2.5 text-[10.5px] leading-5 text-muted"><input type="checkbox" checked={form.privacy} onChange={(e) => update('privacy', e.target.checked)} className="mt-1 accent-emerald" required /> I have read the <Link to="/privacy" className="font-semibold text-emerald underline">privacy notice</Link> and consent to processing for account and KYC purposes.</label>
        </div>
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[11px] text-danger">{error}</p>}
        {debug && <Callout tone="info" title="Local verification code">Email verification code: <strong>{debug}</strong></Callout>}
        <button className="btn-dark min-h-12 w-full" disabled={busy}>{busy ? <><Spinner /> Creating account…</> : <>Create my account <ArrowRight className="h-3.5 w-3.5" /></>}</button>
        <p className="text-center text-[9px] leading-4 text-muted">Budget S Bank is not a licensed bank or deposit-taking institution. {config?.regulatory.simulation_mode ? 'No live disbursement occurs in this environment.' : ''}</p>
        <div className="text-center text-[10.5px] text-muted">Already have an account? <Link to="/login" className="font-semibold text-emerald">Sign in</Link></div>
      </form>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request')
  const [email, setEmail] = useState(''); const [code, setCode] = useState(''); const [password, setPassword] = useState('')
  const [debug, setDebug] = useState<string | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  const { toast } = useToast()

  const request = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const { api } = await import('../../lib/api')
      const response = await api.post('/auth/forgot-password', { email })
      setDebug(response.data.debug_code ?? null); setStep('reset'); toast(response.data.message, 'info')
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  const reset = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const { api } = await import('../../lib/api')
      await api.post('/auth/reset-password', { email, code, password, password_confirmation: password })
      setStep('done'); toast('Password updated.', 'success')
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <AuthShell eyebrow="Account recovery" title={step === 'done' ? 'Password updated.' : 'Reset access.'} copy="We issue a short-lived code to the registered email address. Codes are rate limited and never shown in production.">
      {step === 'request' && <form onSubmit={request} className="space-y-4"><Field label="Registered email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" required /></Field>{error && <p className="text-[11px] text-danger">{error}</p>}<button className="btn-dark min-h-12 w-full" disabled={busy}>{busy ? <Spinner /> : 'Send reset code'}</button></form>}
      {step === 'reset' && <form onSubmit={reset} className="space-y-4"><Field label="Reset code"><input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="input text-center text-[20px] tracking-[0.4em]" inputMode="numeric" required /></Field><Field label="New password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input" minLength={10} required /></Field>{debug && <Callout tone="info" title="Local development code">{debug}</Callout>}{error && <p className="text-[11px] text-danger">{error}</p>}<button className="btn-dark min-h-12 w-full" disabled={busy}>{busy ? <Spinner /> : 'Update password'}</button></form>}
      {step === 'done' && <div className="text-center"><BadgeCheck className="mx-auto h-10 w-10 text-emerald" /><p className="mt-4 text-[12px] text-muted">You can now sign in with your new password.</p><Link to="/login" className="btn-dark mt-5 w-full">Return to sign in</Link></div>}
      <div className="mt-5 flex items-center justify-center gap-2 text-[9px] text-muted"><ShieldCheck className="h-3 w-3" /> Codes expire after 15 minutes.</div>
    </AuthShell>
  )
}


export function StaffLoginPage() {
  const { login, verifyTwoFactor, user } = useAuth()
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
      const result = await login(email, password, 'staff')
      if (result.twoFactorRequired) {
        setChallenge({ token: result.challengeToken ?? '', destination: result.destination, debugCode: result.debugCode })
        push(`A staff sign-in code was sent to ${result.destination}.`, 'info')
      } else {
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
          <div className="relative flex items-center gap-2 text-[9px] text-white/30"><span className="h-1.5 w-1.5 rounded-full bg-gold" /> Budget S Bank · Staff access gateway</div>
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
                  <BiometricLoginButton email={email} portal="staff" />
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
