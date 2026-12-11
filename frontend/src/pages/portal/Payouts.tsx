import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight, CheckCircle2, Landmark, RefreshCw, ShieldCheck, Wallet,
} from 'lucide-react'
import { api, apiErrorMessage } from '../../lib/api'
import { dateTime, money, titleCase } from '../../lib/format'
import type { PayoutConfig, PayoutRequest } from '../../types'
import { Badge, Callout, Field, PageLoader, Spinner } from '../../components/UI'
import { useToast } from '../../context/ToastContext'

interface PayoutPage {
  data: PayoutRequest[]
  current_page: number
  last_page: number
  total: number
}

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `payout-${Date.now()}-${Math.random().toString(16).slice(2)}`)

const tone = (status: string) => status === 'successful' ? 'green' : status === 'failed' ? 'red' : status === 'reversed' ? 'gold' : 'neutral'

export function PayoutsPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [narration, setNarration] = useState('')
  const [pin, setPin] = useState('')
  const [verified, setVerified] = useState<{ bank_code: string; bank_name: string; account_number: string; account_name: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [last, setLast] = useState<PayoutRequest | null>(null)

  const config = useQuery({
    queryKey: ['payout-config'],
    queryFn: async () => (await api.get('/customer/payouts/config')).data.data as PayoutConfig,
  })

  const banks = useQuery({
    queryKey: ['payout-banks'],
    queryFn: async () => (await api.get('/customer/payouts/banks')).data.data as Array<{ code: string; name: string }>,
    enabled: Boolean(config.data?.enabled),
  })

  const history = useQuery({
    queryKey: ['payouts'],
    queryFn: async () => (await api.get('/customer/payouts')).data as PayoutPage,
  })

  const selectedBank = useMemo(() => banks.data?.find((bank) => bank.code === bankCode), [banks.data, bankCode])
  const min = Number(config.data?.min_amount ?? 100)
  const max = Number(config.data?.max_amount ?? 1000000)

  const resetVerification = () => { setVerified(null) }

  const verifyAccount = async () => {
    setError('')
    if (!bankCode) { setError('Select a bank first.'); return }
    if (accountNumber.length !== 10) { setError('Enter a 10-digit account number.'); return }
    setBusy('verify')
    try {
      const response = await api.post('/customer/payouts/name-enquiry', { bank_code: bankCode, account_number: accountNumber })
      setVerified(response.data.data)
      toast('Account name verified.', 'success')
    } catch (err) {
      setError(apiErrorMessage(err))
      setVerified(null)
    } finally {
      setBusy(null)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!verified) { setError('Verify the beneficiary account before withdrawing.'); return }
    const value = Number(amount)
    if (!Number.isFinite(value) || value < min || value > max) {
      setError(`Enter an amount between ${money(min)} and ${money(max)}.`)
      return
    }
    setBusy('submit')
    try {
      const response = await api.post('/customer/payouts', {
        amount: value,
        bank_code: verified.bank_code,
        bank_name: verified.bank_name || selectedBank?.name || 'Bank',
        account_number: verified.account_number,
        account_name: verified.account_name,
        narration: narration || undefined,
        transaction_pin: pin,
        idempotency_key: newKey(),
      })
      const payout = response.data.data as PayoutRequest
      setLast(payout)
      toast(response.data.message, 'success')
      setAmount(''); setPin(''); setNarration(''); resetVerification()
      await queryClient.invalidateQueries({ queryKey: ['payouts'] })
      await queryClient.invalidateQueries({ queryKey: ['banking'] })
      await queryClient.invalidateQueries({ queryKey: ['activity'] })
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const refresh = async (payout: PayoutRequest) => {
    setBusy(`refresh-${payout.id}`)
    try {
      const response = await api.post(`/customer/payouts/${payout.id}/refresh`)
      const updated = response.data.data as PayoutRequest
      setLast((current) => current?.id === updated.id ? updated : current)
      toast(response.data.message, updated.status === 'successful' ? 'success' : 'info')
      await queryClient.invalidateQueries({ queryKey: ['payouts'] })
      await queryClient.invalidateQueries({ queryKey: ['banking'] })
      await queryClient.invalidateQueries({ queryKey: ['activity'] })
    } catch (err) {
      toast(apiErrorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  if (config.isLoading || history.isLoading) return <PageLoader label="Loading withdrawals" />

  const enabled = Boolean(config.data?.enabled)

  return (
    <div className="space-y-3.5 pb-2">
      <header>
        <h1 className="text-[26px] font-extrabold leading-none tracking-[-0.035em]">Withdraw to bank.</h1>
        <p className="mt-1.5 text-[11px] leading-5 text-muted">
          Send money from your Budget Save wallet to any Nigerian bank account. The bank confirms every transfer before it is marked successful.
        </p>
      </header>

      {!enabled ? (
        <Callout tone="warning" title="Bank payouts are not enabled yet">
          {config.data?.mock
            ? 'The payout simulator is available in this environment.'
            : 'Wema payout access is pending verification of the official specification, credentials and limits.'}
          <Link to="/portal/money?action=withdraw" className="mt-2 block font-bold text-emerald">Use sandbox withdrawal instead →</Link>
        </Callout>
      ) : (
        <>
          {config.data?.mock ? (
            <div className="rounded-xl border border-gold/30 bg-gold-soft/60 px-3 py-2 text-[10px] text-[#715200]">
              Simulator mode. No real bank transfer will be made.
            </div>
          ) : null}

          <form onSubmit={submit} className="app-card space-y-3 p-4">
            <div className="flex items-center gap-2"><ArrowUpRight className="h-4 w-4 text-emerald" /><p className="text-[12px] font-bold">New withdrawal</p></div>

            <Field label="Amount" hint={`Available in your wallet · min ${money(min)}`}>
              <input value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" className="input" placeholder="0.00" />
            </Field>

            <Field label="Destination bank">
              <select value={bankCode} onChange={(event) => { setBankCode(event.target.value); resetVerification() }} className="input">
                <option value="">Select a bank</option>
                {(banks.data ?? []).map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
              </select>
            </Field>

            <Field label="Account number">
              <div className="flex gap-2">
                <input value={accountNumber} onChange={(event) => { setAccountNumber(event.target.value.replace(/\D/g, '').slice(0, 10)); resetVerification() }} inputMode="numeric" className="input flex-1 font-mono tracking-[0.12em]" placeholder="10-digit account number" maxLength={10} />
                <button type="button" onClick={() => void verifyAccount()} disabled={busy === 'verify' || accountNumber.length !== 10 || !bankCode} className="btn-outline shrink-0 !px-3 !text-[10px] disabled:opacity-50">
                  {busy === 'verify' ? <Spinner /> : 'Verify'}
                </button>
              </div>
            </Field>

            {verified ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald/20 bg-emerald-soft/60 px-3 py-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald" />
                <div><p className="text-[10.5px] font-bold">{verified.account_name}</p><p className="text-[8.5px] text-muted">{verified.bank_name} · {verified.account_number}</p></div>
              </div>
            ) : null}

            <Field label="Narration (optional)">
              <input value={narration} onChange={(event) => setNarration(event.target.value.slice(0, 120))} className="input" placeholder="What is this for?" />
            </Field>

            <Field label="Transaction PIN">
              <input value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} type="password" inputMode="numeric" className="input tracking-[0.4em]" placeholder="••••" maxLength={4} />
            </Field>

            {error ? <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10.5px] text-danger">{error}</p> : null}

            <button type="submit" disabled={busy === 'submit'} className="btn-primary w-full disabled:opacity-60">
              {busy === 'submit' ? <><Spinner /> Submitting…</> : `Withdraw ${amount ? money(Number(amount)) : ''}`}
            </button>
            <p className="text-center text-[8.5px] leading-4 text-muted">A pending or unknown status is not a failure. Do not retry until the bank status is confirmed.</p>
          </form>

          {last ? (
            <section className="app-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-[9px] uppercase tracking-[0.1em] text-muted">Last withdrawal</p><p className="mt-1 text-[13px] font-bold">{money(last.amount)}</p><p className="text-[9px] text-muted">{last.bank_name} · {last.account_number}</p></div>
                <Badge tone={tone(last.status)}>{titleCase(last.status)}</Badge>
              </div>
              <p className="mt-2 text-[9px] text-muted">{last.reference} · {dateTime(last.created_at)}</p>
              {last.provider_message ? <p className="mt-1 text-[9.5px] leading-4 text-muted">{last.provider_message}</p> : null}
              {last.can_reconcile ? (
                <button onClick={() => void refresh(last)} disabled={busy === `refresh-${last.id}`} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[9.5px] font-bold text-ink disabled:opacity-50">
                  <RefreshCw className={`h-3.5 w-3.5 ${busy === `refresh-${last.id}` ? 'animate-spin' : ''}`} /> Check bank status
                </button>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      <section className="app-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
          <p className="text-[11px] font-bold">Withdrawal history</p>
          <span className="text-[8.5px] text-muted">{history.data?.total ?? 0} total</span>
        </div>
        {!history.data?.data.length ? (
          <div className="px-4 py-8 text-center">
            <Wallet className="mx-auto h-5 w-5 text-muted" />
            <p className="mt-2 text-[10.5px] font-bold">No withdrawals yet</p>
            <p className="mt-0.5 text-[9px] text-muted">Bank withdrawals will appear here with their live status.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line/60">
            {history.data.data.map((payout) => (
              <li key={payout.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream text-emerald"><Landmark className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[10.5px] font-semibold">{payout.bank_name} · {payout.account_number}</p>
                  <p className="text-[8.5px] text-muted">{dateTime(payout.created_at)} · {payout.reference}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10.5px] font-bold">−{money(payout.amount)}</p>
                  <Badge tone={tone(payout.status)}>{titleCase(payout.status)}</Badge>
                  {payout.can_reconcile ? <button onClick={() => void refresh(payout)} disabled={busy === `refresh-${payout.id}`} className="mt-1 block text-[8px] font-bold text-emerald disabled:opacity-50">Refresh</button> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="app-card flex items-start gap-3 p-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-soft text-emerald"><ShieldCheck className="h-4 w-4" /></span>
        <p className="text-[9.5px] leading-4 text-muted">
          Withdrawals are processed by Wema Bank. A timeout is treated as unknown, never as a failure. Funds stay reserved until the bank confirms success, failure or reversal.
        </p>
      </div>

      <p className="text-center text-[8.5px] leading-4 text-muted">Budget Save is not a bank. Bank payouts require approved Wema merchant access and regulatory authorization.</p>
    </div>
  )
}
