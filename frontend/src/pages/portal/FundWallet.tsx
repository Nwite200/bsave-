import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownLeft, Building2, Check, Copy, Landmark, LockKeyhole, RefreshCw, ShieldCheck,
  Wallet,
} from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, money, titleCase } from '../../lib/format'
import type { AlatPayOverview } from '../../types'
import { Badge, Callout, Field, PageLoader, Spinner } from '../../components/UI'
import { usePublicConfig } from '../../hooks/usePublicConfig'
import { useToast } from '../../context/ToastContext'

export function FundWalletPage() {
  const { data: config } = usePublicConfig()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [bvn, setBvn] = useState('')
  const [consent, setConsent] = useState(false)
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [lastCheck, setLastCheck] = useState<string | null>(null)
  const syncRef = useRef<() => void>(() => {})

  const query = useQuery({
    queryKey: ['alatpay'],
    queryFn: async () => (await api.get('/customer/alatpay')).data.data as AlatPayOverview,
  })

  const data = query.data
  const wallet = data?.wallet
  const active = wallet?.status === 'active' && Boolean(wallet.account_number)

  const refreshMoney = async () => {
    await queryClient.invalidateQueries({ queryKey: ['alatpay'] })
    await queryClient.invalidateQueries({ queryKey: ['banking'] })
    await queryClient.invalidateQueries({ queryKey: ['activity'] })
  }

  const sync = async (silent = false) => {
    if (!active) return
    setBusy('sync')
    try {
      const response = await api.post('/customer/alatpay/sync')
      const credited = Number(response.data?.data?.credited ?? 0)
      setLastCheck(new Date().toISOString())
      await refreshMoney()
      if (credited > 0) toast(`${credited} payment${credited === 1 ? '' : 's'} credited to your wallet.`, 'success')
      else if (!silent) toast('No new payments yet. Transfers can take a minute to appear.', 'info')
    } catch (err) {
      if (!silent) toast(apiErrorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }
  syncRef.current = () => { void sync(true) }

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => syncRef.current(), 60000)
    return () => window.clearInterval(timer)
  }, [active])

  const createWallet = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!consent) { setError('Authorise ALATPay/Wema to use your BVN to create the account.'); return }
    setBusy('create')
    try {
      const response = await api.post('/customer/alatpay/wallet', { bvn, consent: true })
      toast(response.data?.message ?? 'OTP sent.', 'success')
      setBvn('')
      setConsent(false)
      await refreshMoney()
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const verify = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setBusy('verify')
    try {
      const response = await api.post('/customer/alatpay/wallet/verify', { otp })
      toast(response.data?.message ?? 'Account activated.', 'success')
      setOtp('')
      await refreshMoney()
      await sync(true)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const copy = async () => {
    if (!wallet?.account_number) return
    try {
      await navigator.clipboard.writeText(wallet.account_number)
      setCopied(true)
      toast('Account number copied.', 'success')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast('Could not copy the account number.', 'error')
    }
  }

  if (query.isLoading) return <PageLoader label="Loading your funding account" />

  if (query.error || !data) {
    return (
      <div className="space-y-3.5 pb-2">
        <h1 className="text-[26px] font-extrabold leading-none tracking-[-0.035em]">Add money.</h1>
        <Callout tone="warning" title="Funding is unavailable">{apiErrorMessage(query.error)}</Callout>
      </div>
    )
  }

  return (
    <div className="space-y-3.5 pb-2">
      <header>
        <h1 className="text-[26px] font-extrabold leading-none tracking-[-0.035em]">Add money.</h1>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">
          Transfer from any Nigerian bank app into your dedicated {data.bank_name} account. Your wallet updates after the payment is confirmed.
        </p>
      </header>

      {!data.enabled || !data.configured ? (
        <Callout tone="warning" title="Bank funding is not configured yet">
          The dedicated account service is not live on this environment. You can still use sandbox test funds below.
        </Callout>
      ) : null}

      {data.mock ? (
        <div className="rounded-xl border border-gold/30 bg-gold-soft/60 px-3 py-2 text-[10px] text-[#715200]">
          ALATPay simulator mode. No real bank account is created in this environment.
        </div>
      ) : null}

      {active ? (
        <>
          <section className="relative overflow-hidden rounded-[22px] bg-[linear-gradient(140deg,#062e1d,#0b5d38_60%,#0a3b24)] p-4 text-white shadow-xl">
            <span className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-gold/20 blur-2xl" />
            <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[8px] font-bold uppercase tracking-[0.14em] text-white/45">Your dedicated account</p>
                  <p className="mt-1 text-[12px] font-bold text-white/80">{wallet?.account_name}</p>
                </div>
                <Badge tone="green">{titleCase(wallet?.status ?? 'active')}</Badge>
              </div>

              <div className="mt-4 rounded-xl bg-white/[0.08] p-3">
                <div className="flex items-center gap-2 text-[9px] uppercase tracking-[0.1em] text-white/45"><Landmark className="h-3.5 w-3.5 text-gold" /> {wallet?.bank_name} · {wallet?.account_number}</div>
                <p className="mt-2 font-mono text-[24px] font-extrabold tracking-[0.06em]">{wallet?.account_number}</p>
                <div className="mt-2 flex items-center gap-2">
                  <button onClick={() => void copy()} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[9.5px] font-bold text-white">
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? 'Copied' : 'Copy account number'}
                  </button>
                  <span className="text-[8.5px] text-white/35">Transfers only</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                <div><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Total received</p><p className="mt-0.5 text-[14px] font-bold text-gold">{money(data.summary.total_collected)}</p></div>
                <div className="text-right"><p className="text-[8px] uppercase tracking-[0.08em] text-white/45">Payments</p><p className="mt-0.5 text-[14px] font-bold">{data.summary.collections}</p></div>
              </div>
            </div>
          </section>

          <button onClick={() => void sync()} disabled={busy === 'sync'} className="btn-primary w-full disabled:opacity-60">
            {busy === 'sync' ? <><Spinner /> Checking…</> : <><RefreshCw className="h-4 w-4" /> Check for payment</>}
          </button>
          <p className="-mt-1 text-center text-[8.5px] text-muted">
            {lastCheck ? `Last checked ${dateTime(lastCheck)}. ` : ''}We also check automatically every few minutes.
          </p>

          <div className="app-card p-3.5">
            <p className="text-[10.5px] font-bold">How it works</p>
            <ol className="mt-2 space-y-1.5 text-[9.5px] leading-4 text-muted">
              <li>1. Open your bank app and transfer any amount to the account above.</li>
              <li>2. Keep the transfer name and narration unchanged so it can be matched.</li>
              <li>3. ALATPay confirms the transfer; the amount lands in your Budget Save wallet.</li>
            </ol>
          </div>

          <section className="app-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
              <p className="text-[11px] font-bold">Recent bank transfers</p>
              <span className="text-[8.5px] text-muted">{data.summary.collections} total</span>
            </div>
            {wallet?.collections?.length ? (
              <ul className="divide-y divide-line/60">
                {wallet.collections.map((collection) => (
                  <li key={collection.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><ArrowDownLeft className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] font-semibold">{collection.narration || 'Bank transfer'}</p>
                      <p className="text-[8.5px] text-muted">{dateTime(collection.paid_at ?? collection.credited_at)} · {titleCase(collection.status)}</p>
                    </div>
                    <p className="text-[11px] font-bold text-emerald">+{money(collection.amount)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-4 py-8 text-center">
                <Wallet className="mx-auto h-5 w-5 text-muted" />
                <p className="mt-2 text-[10.5px] font-bold">No bank transfers yet</p>
                <p className="mt-0.5 text-[9px] text-muted">Your first transfer will appear here after confirmation.</p>
              </div>
            )}
          </section>
        </>
      ) : wallet?.status === 'otp_pending' ? (
        <section className="app-card p-4">
          <div className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-emerald" /><p className="text-[12px] font-bold">Verify your BVN phone number</p></div>
          <p className="mt-1.5 text-[10px] leading-4 text-muted">ALATPay sent a 6-digit OTP to the phone number linked to your BVN. Enter it to activate your dedicated account.</p>
          <form onSubmit={verify} className="mt-3 space-y-3">
            <Field label="OTP">
              <input value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className="input text-center text-[20px] tracking-[0.4em]" placeholder="000000" maxLength={6} />
            </Field>
            {error ? <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p> : null}
            <button type="submit" disabled={busy === 'verify' || otp.length !== 6} className="btn-primary w-full disabled:opacity-60">{busy === 'verify' ? <><Spinner /> Verifying…</> : 'Activate my account'}</button>
          </form>
        </section>
      ) : (
        <section className="app-card p-4">
          <div className="flex items-center gap-2"><Building2 className="h-4 w-4 text-emerald" /><p className="text-[12px] font-bold">Get your dedicated Wema account</p></div>
          <p className="mt-1.5 text-[10px] leading-4 text-muted">ALATPay creates a personal account number for you. Transfers into it are credited to your Budget Save wallet.</p>

          {!data.setup.kyc_verified || !data.setup.bvn_on_file ? (
            <div className="mt-3 rounded-xl border border-gold/30 bg-gold-soft/60 p-3 text-[10px] leading-4 text-[#715200]">
              {!data.setup.kyc_verified
                ? 'Complete KYC verification first. Your BVN is required to create the account.'
                : 'Add your BVN to your KYC profile first. It is required to create the account.'}
              <Link to="/portal/kyc" className="mt-2 block font-bold text-emerald">Go to KYC →</Link>
            </div>
          ) : (
            <form onSubmit={createWallet} className="mt-3 space-y-3">
              <Field label="BVN" hint={data.setup.bvn_last4 ? `BVN ending ${data.setup.bvn_last4} is on your KYC profile. Re-enter it to authorise the account.` : 'Enter your 11-digit BVN.'}>
                <input value={bvn} onChange={(event) => setBvn(event.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" className="input font-mono tracking-[0.15em]" placeholder="11-digit BVN" maxLength={11} />
              </Field>
              <label className="flex items-start gap-2 text-[9.5px] leading-4 text-muted">
                <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5" />
                <span>I authorise ALATPay/Wema Bank to use my BVN to create this dedicated account. My BVN is sent securely to ALATPay and is not stored by Budget Save.</span>
              </label>
              {error ? <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p> : null}
              <button type="submit" disabled={busy === 'create' || bvn.length !== 11} className="btn-primary w-full disabled:opacity-60">{busy === 'create' ? <><Spinner /> Creating…</> : 'Create my account'}</button>
            </form>
          )}
        </section>
      )}

      <div className="app-card flex items-start gap-3 p-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><ShieldCheck className="h-4 w-4" /></span>
        <div>
          <p className="text-[10px] font-bold">Held with ALATPay/Wema Bank</p>
          <p className="mt-0.5 text-[9px] leading-4 text-muted">Collections are received by ALATPay and reconciled into your Budget Save wallet. Outgoing transfers remain in the sandbox until the payout integration is enabled.</p>
        </div>
      </div>

      {config?.regulatory.simulation_mode ? (
        <Link to="/portal/money?action=deposit" className="app-card flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-cream text-emerald"><Wallet className="h-4 w-4" /></span>
          <span className="flex-1"><span className="block text-[10.5px] font-bold">Testing? Add sandbox funds</span><span className="block text-[9px] text-muted">Add simulated money for demos and QA.</span></span>
        </Link>
      ) : null}

      <p className="text-center text-[8.5px] leading-4 text-muted">Bank transfers are collected by ALATPay (Wema Bank). Budget Save is not a bank.</p>
    </div>
  )
}
