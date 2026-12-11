import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Check, Copy, FileText, Gem, Landmark,
  LockKeyhole, PiggyBank, Plus, Receipt, ReceiptText, Send, Wallet, X,
} from 'lucide-react'
import { api, apiErrorMessage, downloadFile } from '../../lib/api'
import { dateTime, money, titleCase } from '../../lib/format'
import type { SandboxDashboard, SandboxTransaction } from '../../types'
import { Badge, Callout, EmptyState, Field, Modal, PageHeader, PageLoader, Spinner } from '../../components/UI'
import { ReceiptSheet } from '../../components/ReceiptSheet'
import { transactionReceipt } from '../../lib/receiptData'
import type { ReceiptData } from '../../lib/receipt'
import { useToast } from '../../context/ToastContext'

type Dialog = 'deposit' | 'send' | 'withdraw' | 'save' | 'repay' | 'pin' | null

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
  ? crypto.randomUUID()
  : `sandbox-${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function MoneyPage() {
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [copied, setCopied] = useState(false)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    const requested = params.get('action')
    if (requested && ['deposit', 'send', 'withdraw', 'save', 'repay', 'pin'].includes(requested)) {
      setDialog(requested as Dialog)
      params.delete('action')
      setParams(params, { replace: true })
    }
  }, [params, setParams])

  const { data, isLoading, error } = useQuery({
    queryKey: ['banking'],
    queryFn: async () => (await api.get('/customer/banking')).data.data as SandboxDashboard,
    retry: false,
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['banking'] })
    await queryClient.invalidateQueries({ queryKey: ['savings-goals'] })
    await queryClient.invalidateQueries({ queryKey: ['loans'] })
  }

  const copyAccount = async () => {
    if (!data) return
    try {
      await navigator.clipboard.writeText(data.account.account_number)
      setCopied(true)
      toast('Sandbox account number copied.', 'success')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast('Could not copy the account number.', 'error')
    }
  }

  if (isLoading) return <PageLoader label="Loading your money" />
  if (error || !data) {
    return (
      <div>
        <PageHeader title="Money" copy="Accounts, payments and savings in one place." />
        <Callout tone="warning" title="Banking is not enabled">
          {apiErrorMessage(error)}
        </Callout>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Money"
        copy="Your sandbox account, payments and savings."
        badge={<Badge tone="gold" dot>Sandbox funds</Badge>}
      />

      <Callout tone="warning" title="Sandbox banking — not real money">
        This wallet is a test environment. Funds, transfers and savings are simulated inside Budget Save and are not held by a bank or partner. Live banking is enabled only after a licensed partner is connected.
      </Callout>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="relative overflow-hidden rounded-2xl bg-ink p-5 text-white shadow-xl sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-10 h-48 w-48 rounded-full bg-gold/15 blur-3xl" />
          <div className="relative">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/45">Available balance</p>
                <p className="display mt-2 text-[2.6rem] leading-none sm:text-[3.1rem]">{money(data.account.available_balance)}</p>
              </div>
              <span className="rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.12em] text-gold">Sandbox</span>
            </div>
            <button onClick={() => void copyAccount()} className="mt-4 flex items-center gap-2 rounded-lg text-left text-[10.5px] text-white/55 transition hover:text-white">
              <Landmark className="h-3.5 w-3.5 text-gold" />
              <span className="font-mono tracking-[0.08em]">{data.account.account_number}</span>
              {copied ? <Check className="h-3 w-3 text-emerald" /> : <Copy className="h-3 w-3" />}
            </button>
            <p className="mt-1 text-[9px] text-white/35">{data.account.account_name} · {data.account.reference}</p>
            {data.account.daily_out_limit && <p className="mt-2 text-[8.5px] text-white/35">Limits: {money(data.account.per_transaction_limit)} per transaction · {money(data.account.daily_out_limit)} daily</p>}

            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-[9px]">
              <div><p className="text-white/40">Money in · month</p><p className="mt-1 text-[12px] font-bold text-emerald">{money(data.month.money_in)}</p></div>
              <div><p className="text-white/40">Money out · month</p><p className="mt-1 text-[12px] font-bold text-gold">{money(data.month.money_out)}</p></div>
              <div><p className="text-white/40">In savings</p><p className="mt-1 text-[12px] font-bold">{money(data.savings_funded)}</p></div>
            </div>
          </div>
        </section>

        <section className="app-keep-cols grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
          <Action icon={<Plus className="h-4 w-4" />} label="Add money" copy="Bank transfer" onClick={() => navigate('/portal/fund')} />
          <Action icon={<Send className="h-4 w-4" />} label="Send" copy="To any Nigerian bank" onClick={() => setDialog('send')} />
          <Action icon={<Banknote className="h-4 w-4" />} label="Withdraw" copy="To an external destination" onClick={() => setDialog('withdraw')} />
          <Action icon={<Gem className="h-4 w-4" />} label="Invest" copy="2.5% monthly" onClick={() => navigate('/portal/invest')} />
          <Action icon={<PiggyBank className="h-4 w-4" />} label="Save" copy="Fund a goal" onClick={() => setDialog('save')} />
          <Action icon={<ReceiptText className="h-4 w-4" />} label="Repay loan" copy="From this wallet" onClick={() => setDialog('repay')} />
          <Action icon={<Receipt className="h-4 w-4" />} label="Pay bill" copy="Power, airtime, TV" onClick={() => navigate('/portal/bills')} />
          <Action icon={<FileText className="h-4 w-4" />} label="Statement" copy="This month · CSV" onClick={() => void downloadFile('/customer/banking/statement/download', 'budget-save-statement.csv')} />
          <Action icon={<LockKeyhole className="h-4 w-4" />} label="Security PIN" copy="Required to move money" onClick={() => setDialog('pin')} />
        </section>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="surface p-5">
          <div className="flex items-center justify-between">
            <div><p className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted">Activity</p><h2 className="display mt-1 text-[1.2rem]">Recent transactions</h2></div>
            <Link to="/portal/activity" className="text-[10px] font-bold text-emerald">View all →</Link>
          </div>
          {data.recent.length === 0 ? (
            <div className="mt-4"><EmptyState icon={<Wallet className="h-5 w-5" />} title="No transactions yet" copy="Add sandbox funds to start testing deposits, transfers, savings and loan repayments." /></div>
          ) : (
            <ul className="mt-4 divide-y">
              {data.recent.map((transaction) => <TransactionRow key={transaction.id} transaction={transaction} onSelect={() => { setReceipt(transactionReceipt(transaction)); setReceiptOpen(true) }} />)}
            </ul>
          )}
        </section>

        <div className="space-y-4">
          <section className="surface p-5">
            <div className="flex items-center justify-between"><h2 className="text-[12px] font-bold">Savings goals</h2><button onClick={() => setDialog('save')} className="text-[9.5px] font-bold text-emerald">Fund →</button></div>
            {data.goals.length === 0 ? <p className="mt-3 text-[10.5px] text-muted">No active goals. Create one in Savings & Goals.</p> : (
              <ul className="mt-3 space-y-2.5">
                {data.goals.slice(0, 4).map((goal) => (
                  <li key={goal.id} className="flex items-center justify-between gap-3 rounded-lg border bg-cream/40 px-3 py-2.5">
                    <div className="min-w-0"><p className="truncate text-[11px] font-bold">{goal.name}</p><p className="text-[8.5px] text-muted">{goal.reference}</p></div>
                    <div className="text-right"><p className="text-[11px] font-bold text-emerald">{money(goal.sandbox_balance)}</p><p className="text-[8px] text-muted">of {money(goal.target_amount)}</p></div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="surface p-5">
            <div className="flex items-center justify-between"><h2 className="text-[12px] font-bold">Loans</h2><button onClick={() => setDialog('repay')} className="text-[9.5px] font-bold text-emerald">Repay →</button></div>
            {data.loans.length === 0 ? <p className="mt-3 text-[10.5px] text-muted">No active loans.</p> : (
              <ul className="mt-3 space-y-2.5">
                {data.loans.slice(0, 3).map((loan) => (
                  <li key={loan.id} className="flex items-center justify-between gap-3 rounded-lg border bg-cream/40 px-3 py-2.5">
                    <div><p className="text-[11px] font-bold">{loan.reference}</p><p className="text-[8.5px] text-muted">{titleCase(loan.status)}</p></div>
                    <div className="text-right"><p className="text-[11px] font-bold text-gold">{money(loan.outstanding_balance)}</p><p className="text-[8px] text-muted">outstanding</p></div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <DepositModal open={dialog === 'deposit'} onClose={() => setDialog(null)} onDone={refresh} />
      <SendModal open={dialog === 'send'} onClose={() => setDialog(null)} onDone={refresh} beneficiaries={data.beneficiaries} />
      <WithdrawModal open={dialog === 'withdraw'} onClose={() => setDialog(null)} onDone={refresh} />
      <SaveModal open={dialog === 'save'} onClose={() => setDialog(null)} onDone={refresh} goals={data.goals} />
      <RepayModal open={dialog === 'repay'} onClose={() => setDialog(null)} onDone={refresh} loans={data.loans} />
      <PinModal open={dialog === 'pin'} onClose={() => setDialog(null)} />

      <ReceiptSheet open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={receipt} />
    </div>
  )
}

function Action({ icon, label, copy, onClick }: { icon: ReactNode; label: string; copy: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group flex min-h-[92px] flex-col items-start justify-between rounded-xl border bg-paper p-3.5 text-left transition hover:border-emerald/40 hover:shadow-sm">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-soft text-emerald transition group-hover:bg-emerald group-hover:text-white">{icon}</span>
      <span><span className="block text-[10.5px] font-bold">{label}</span><span className="block text-[8.5px] text-muted">{copy}</span></span>
    </button>
  )
}

const typeMeta: Record<string, { label: string; icon: ReactNode; tone: string }> = {
  deposit: { label: 'Sandbox funding', icon: <ArrowDownLeft className="h-3.5 w-3.5" />, tone: 'text-emerald' },
  withdrawal: { label: 'Withdrawal', icon: <ArrowUpRight className="h-3.5 w-3.5" />, tone: 'text-gold' },
  transfer_in: { label: 'Transfer received', icon: <ArrowDownLeft className="h-3.5 w-3.5" />, tone: 'text-emerald' },
  transfer_out: { label: 'Transfer sent', icon: <ArrowUpRight className="h-3.5 w-3.5" />, tone: 'text-gold' },
  savings_in: { label: 'Saved to goal', icon: <PiggyBank className="h-3.5 w-3.5" />, tone: 'text-emerald' },
  savings_out: { label: 'Savings withdrawal', icon: <PiggyBank className="h-3.5 w-3.5" />, tone: 'text-gold' },
  loan_repayment: { label: 'Loan repayment', icon: <ReceiptText className="h-3.5 w-3.5" />, tone: 'text-gold' },
  bill_payment: { label: 'Bill payment', icon: <Receipt className="h-3.5 w-3.5" />, tone: 'text-gold' },
}

function TransactionRow({ transaction, onSelect }: { transaction: SandboxTransaction; onSelect?: () => void }) {
  const meta = typeMeta[transaction.type] ?? { label: titleCase(transaction.type), icon: <ArrowLeftRight className="h-3.5 w-3.5" />, tone: 'text-muted' }
  const credit = transaction.direction === 'credit'
  return (
    <li className="-mx-2 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-3 transition hover:bg-cream/70" onClick={onSelect}>
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cream ${meta.tone}`}>{meta.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-bold">{meta.label}</p>
        <p className="truncate text-[8.5px] text-muted">{transaction.counterparty_name || transaction.narration || transaction.reference}</p>
      </div>
      <div className="text-right">
        <p className={`text-[11px] font-bold ${credit ? 'text-emerald' : 'text-ink'}`}>{credit ? '+' : '−'}{money(transaction.amount)}</p>
        <p className="text-[8px] text-muted">{dateTime(transaction.created_at)}</p>
      </div>
    </li>
  )
}

function AmountField({ value, onChange, label = 'Amount (NGN)' }: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <Field label={label}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-muted">₦</span>
        <input type="number" min={1} step="0.01" required value={value} onChange={(e) => onChange(e.target.value)} className="input !pl-7" placeholder="0.00" />
      </div>
    </Field>
  )
}

function useAction(onDone: () => Promise<void>, onClose: () => void, success: string) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (request: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try {
      await request()
      toast(success, 'success')
      await onDone()
      onClose()
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }
  return { busy, error, run }
}

function DepositModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [amount, setAmount] = useState('')
  const { busy, error, run } = useAction(onDone, onClose, 'Sandbox funds added.')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(() => api.post('/customer/banking/deposit', { amount, idempotency_key: newKey(), narration: 'Sandbox test funding' }))
  }
  return (
    <Modal open={open} onClose={onClose} title="Add sandbox money" width="max-w-md" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="deposit-form" className="btn-dark" disabled={busy}>{busy ? <Spinner /> : 'Add funds'}</button></>}>
      <form id="deposit-form" onSubmit={submit} className="space-y-3.5">
        <p className="rounded-lg bg-cream px-3 py-2 text-[9.5px] leading-4 text-muted">This adds test funds only. No real money is received, and no bank or partner is involved.</p>
        <AmountField value={amount} onChange={setAmount} />
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
      </form>
    </Modal>
  )
}

function SendModal({ open, onClose, onDone, beneficiaries }: { open: boolean; onClose: () => void; onDone: () => Promise<void>; beneficiaries: SandboxDashboard['beneficiaries'] }) {
  const [mode, setMode] = useState<'bank' | 'wallet'>('bank')
  const [bankCode, setBankCode] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [name, setName] = useState('')
  const [resolved, setResolved] = useState<{ bank_code: string; bank_name: string; account_number: string; account_name: string } | null>(null)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [save, setSave] = useState(false)
  const [pin, setPin] = useState('')
  const [looking, setLooking] = useState(false)
  const { busy, error, run } = useAction(onDone, onClose, 'Transfer completed.')
  const banks = useQuery({
    queryKey: ['banks'],
    queryFn: async () => (await api.get('/customer/banking/banks')).data.data as Array<{ code: string; name: string; short: string; color: string }>,
    staleTime: 60 * 60 * 1000,
  })

  useEffect(() => {
    if (mode !== 'bank') return
    if (!bankCode && banks.data?.length) setBankCode(banks.data[0].code)
  }, [banks.data, bankCode, mode])

  useEffect(() => {
    if (mode !== 'bank') return
    setResolved(null); setName('')
    const digits = accountNumber.replace(/\D/g, '')
    if (digits.length !== 10 || !bankCode) return
    let active = true
    setLooking(true)
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.post('/customer/banking/resolve-bank', { bank_code: bankCode, account_number: digits })
        if (active) setResolved(response.data.data)
      } catch {
        if (active) setResolved(null)
      } finally {
        if (active) setLooking(false)
      }
    }, 350)
    return () => { active = false; window.clearTimeout(timer) }
  }, [accountNumber, bankCode, mode])

  const lookupWallet = async (value: string) => {
    setAccountNumber(value); setName('')
    if (value.trim().length < 6) return
    setLooking(true)
    try {
      const response = await api.get('/customer/banking/lookup', { params: { account_number: value.trim() } })
      setName(response.data.data.account_name)
    } catch {
      setName('')
    } finally { setLooking(false) }
  }

  const changeMode = (next: 'bank' | 'wallet') => {
    setMode(next); setAccountNumber(''); setResolved(null); setName(''); setAmount(''); setPin('')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'bank') {
      void run(() => api.post('/customer/banking/bank-transfer', {
        bank_code: bankCode,
        account_number: accountNumber.replace(/\D/g, ''),
        amount,
        narration: note || null,
        idempotency_key: newKey(),
        transaction_pin: pin,
      }))
    } else {
      void run(() => api.post('/customer/banking/transfer', {
        account_number: accountNumber.trim(), amount, narration: note || null, save_beneficiary: save, idempotency_key: newKey(), transaction_pin: pin,
      }))
    }
  }

  const verified = mode === 'bank' ? Boolean(resolved) : Boolean(name)
  const bank = banks.data?.find((item) => item.code === bankCode)

  return (
    <Modal open={open} onClose={onClose} title="Send money" width="max-w-md" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="send-form" className="btn-dark" disabled={busy || !verified || !amount}>{busy ? <Spinner /> : 'Send'}</button></>}>
      <form id="send-form" onSubmit={submit} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-cream p-1.5">
          <button type="button" onClick={() => changeMode('bank')} className={`rounded-lg py-2 text-[10.5px] font-bold transition ${mode === 'bank' ? 'bg-emerald text-white' : 'text-muted'}`}>To a bank</button>
          <button type="button" onClick={() => changeMode('wallet')} className={`rounded-lg py-2 text-[10.5px] font-bold transition ${mode === 'wallet' ? 'bg-emerald text-white' : 'text-muted'}`}>Budget S wallet</button>
        </div>

        {mode === 'bank' ? (
          <>
            <Field label="Recipient bank">
              <select value={bankCode} onChange={(event) => setBankCode(event.target.value)} className="input" required>
                {banks.isLoading && <option>Loading banks…</option>}
                {banks.data?.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </select>
            </Field>
            <Field label="Account number" hint="10-digit NUBAN">
              <input value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" className="input font-mono tracking-[0.12em]" placeholder="0123456789" required />
            </Field>
            <div className="min-h-[46px]">
              {looking ? <p className="text-[10px] text-muted">Looking up account…</p> : resolved ? (
                <div className="rounded-xl border border-emerald/25 bg-emerald-soft/60 px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.1em] text-emerald-deep"><Check className="h-3 w-3" /> Verified</p>
                  <p className="mt-0.5 text-[11.5px] font-bold">{resolved.account_name}</p>
                  <p className="text-[9.5px] text-muted">{resolved.bank_name} · {resolved.account_number}</p>
                </div>
              ) : accountNumber.length === 10 ? <p className="flex items-center gap-1.5 text-[10px] text-danger"><X className="h-3 w-3" /> Account could not be resolved</p> : <p className="text-[9.5px] text-muted">Bank name and account name appear after you enter 10 digits.</p>}
            </div>
            {bank && <p className="flex items-center gap-1.5 text-[9px] text-muted"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: bank.color }} /> Transfer to {bank.name}. Sandbox transfer — no real bank payout occurs.</p>}
          </>
        ) : (
          <>
            {beneficiaries.length > 0 && (
              <div>
                <p className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.1em] text-muted">Saved sandbox beneficiaries</p>
                <div className="flex flex-wrap gap-1.5">
                  {beneficiaries.slice(0, 5).map((b) => (
                    <button type="button" key={b.id} onClick={() => { setAccountNumber(b.account_number); setName(b.name) }} className="rounded-full border bg-cream px-2.5 py-1 text-[9px] font-semibold hover:border-emerald/40">{b.name}</button>
                  ))}
                </div>
              </div>
            )}
            <Field label="Recipient sandbox account" hint="Account numbers start with SBX">
              <input value={accountNumber} onChange={(e) => void lookupWallet(e.target.value)} required className="input font-mono" placeholder="SBX00000002" />
            </Field>
            <div className="min-h-5 text-[10px]">
              {looking ? <span className="text-muted">Checking account…</span> : name ? <span className="flex items-center gap-1.5 font-semibold text-emerald"><Check className="h-3 w-3" /> {name}</span> : accountNumber.length >= 6 ? <span className="flex items-center gap-1.5 text-danger"><X className="h-3 w-3" /> No sandbox account found</span> : null}
            </div>
          </>
        )}

        <AmountField value={amount} onChange={setAmount} />
        <Field label="Transaction PIN" hint="4 digits · required for every debit"><input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} required className="input tracking-[0.4em]" placeholder="••••" /></Field>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder="What is this for?" /></Field>
        {mode === 'wallet' && <label className="flex items-center gap-2 text-[10px] text-muted"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Save as beneficiary</label>}
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
      </form>
    </Modal>
  )
}

function WithdrawModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [amount, setAmount] = useState('')
  const [destination, setDestination] = useState('')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useAction(onDone, onClose, 'Sandbox withdrawal completed.')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(() => api.post('/customer/banking/withdraw', { amount, destination, idempotency_key: newKey(), transaction_pin: pin }))
  }
  return (
    <Modal open={open} onClose={onClose} title="Withdraw sandbox money" width="max-w-md" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="withdraw-form" className="btn-dark" disabled={busy}>{busy ? <Spinner /> : 'Withdraw'}</button></>}>
      <form id="withdraw-form" onSubmit={submit} className="space-y-3.5">
        <p className="rounded-lg bg-cream px-3 py-2 text-[9.5px] leading-4 text-muted">Sandbox withdrawals reduce your test balance. No real bank payout occurs.</p>
        <AmountField value={amount} onChange={setAmount} />
        <Field label="Destination"><input value={destination} onChange={(e) => setDestination(e.target.value)} required className="input" placeholder="e.g. GTBank •••• 0123 (test)" /></Field>
        <Field label="Transaction PIN"><input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} required className="input tracking-[0.4em]" placeholder="••••" /></Field>
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
      </form>
    </Modal>
  )
}

function SaveModal({ open, onClose, onDone, goals }: { open: boolean; onClose: () => void; onDone: () => Promise<void>; goals: SandboxDashboard['goals'] }) {
  const [goalId, setGoalId] = useState<string>(goals[0] ? String(goals[0].id) : '')
  const [mode, setMode] = useState<'fund' | 'withdraw'>('fund')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useAction(onDone, onClose, 'Savings updated.')
  const goal = useMemo(() => goals.find((g) => String(g.id) === goalId), [goals, goalId])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!goalId) return
    void run(() => api.post(`/customer/banking/savings-goals/${goalId}/${mode}`, { amount, idempotency_key: newKey(), ...(mode === 'fund' ? { transaction_pin: pin } : {}) }))
  }
  return (
    <Modal open={open} onClose={onClose} title="Save from your wallet" width="max-w-md" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="save-form" className="btn-dark" disabled={busy || !goalId}>{busy ? <Spinner /> : mode === 'fund' ? 'Save' : 'Withdraw'}</button></>}>
      <form id="save-form" onSubmit={submit} className="space-y-3.5">
        {goals.length === 0 ? <p className="rounded-lg bg-cream px-3 py-2 text-[10px] text-muted">Create a savings goal first.</p> : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setMode('fund')} className={`rounded-lg border px-3 py-2 text-[10px] font-bold ${mode === 'fund' ? 'border-emerald bg-emerald-soft text-emerald' : 'bg-paper'}`}>Save into goal</button>
              <button type="button" onClick={() => setMode('withdraw')} className={`rounded-lg border px-3 py-2 text-[10px] font-bold ${mode === 'withdraw' ? 'border-emerald bg-emerald-soft text-emerald' : 'bg-paper'}`}>Withdraw</button>
            </div>
            <Field label="Goal">
              <select value={goalId} onChange={(e) => setGoalId(e.target.value)} className="input">
                {goals.map((g) => <option key={g.id} value={g.id}>{g.name} · {money(g.sandbox_balance)}</option>)}
              </select>
            </Field>
            {goal && <p className="text-[9px] text-muted">Currently saved: <span className="font-bold text-emerald">{money(goal.sandbox_balance)}</span> of {money(goal.target_amount)}</p>}
            <AmountField value={amount} onChange={setAmount} label={mode === 'fund' ? 'Amount to save (NGN)' : 'Amount to withdraw (NGN)'} />
            {mode === 'fund' && <Field label="Transaction PIN"><input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} required className="input tracking-[0.4em]" placeholder="••••" /></Field>}
          </>
        )}
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
      </form>
    </Modal>
  )
}

function RepayModal({ open, onClose, onDone, loans }: { open: boolean; onClose: () => void; onDone: () => Promise<void>; loans: SandboxDashboard['loans'] }) {
  const [loanId, setLoanId] = useState<string>(loans[0] ? String(loans[0].id) : '')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useAction(onDone, onClose, 'Loan repayment confirmed.')
  const loan = useMemo(() => loans.find((l) => String(l.id) === loanId), [loans, loanId])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!loanId) return
    void run(() => api.post(`/customer/banking/loans/${loanId}/repay`, { amount, idempotency_key: newKey(), transaction_pin: pin }))
  }
  return (
    <Modal open={open} onClose={onClose} title="Repay from wallet" width="max-w-md" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="repay-form" className="btn-dark" disabled={busy || !loanId}>{busy ? <Spinner /> : 'Repay'}</button></>}>
      <form id="repay-form" onSubmit={submit} className="space-y-3.5">
        {loans.length === 0 ? <p className="rounded-lg bg-cream px-3 py-2 text-[10px] text-muted">No active loans to repay.</p> : (
          <>
            <Field label="Loan">
              <select value={loanId} onChange={(e) => { setLoanId(e.target.value); const found = loans.find((l) => String(l.id) === e.target.value); if (found) setAmount(found.monthly_instalment) }} className="input">
                {loans.map((l) => <option key={l.id} value={l.id}>{l.reference} · {money(l.outstanding_balance)} outstanding</option>)}
              </select>
            </Field>
            {loan && <p className="text-[9px] text-muted">Monthly instalment {money(loan.monthly_instalment)} · outstanding {money(loan.outstanding_balance)}</p>}
            <AmountField value={amount} onChange={setAmount} label="Repayment amount (NGN)" />
            <Field label="Transaction PIN"><input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} required className="input tracking-[0.4em]" placeholder="••••" /></Field>
          </>
        )}
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
      </form>
    </Modal>
  )
}


function PinModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ current_password: '', pin: '', pin_confirmation: '' })

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await api.post('/customer/banking/pin', form)
      toast('Transaction PIN saved.', 'success')
      setForm({ current_password: '', pin: '', pin_confirmation: '' })
      onClose()
    } catch (err) { setError(apiErrorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Transaction PIN" width="max-w-md" footer={<><button onClick={onClose} className="btn-outline">Cancel</button><button form="pin-form" className="btn-dark" disabled={busy}>{busy ? <Spinner /> : 'Save PIN'}</button></>}>
      <form id="pin-form" onSubmit={submit} className="space-y-3.5">
        <p className="rounded-lg bg-cream px-3 py-2 text-[9.5px] leading-4 text-muted">The PIN is required for transfers, withdrawals, savings funding and loan repayment. It is hashed and never shown again.</p>
        <Field label="Account password"><input type="password" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} required className="input" autoComplete="current-password" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="New PIN"><input type="password" inputMode="numeric" maxLength={4} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} required className="input tracking-[0.4em]" placeholder="••••" /></Field>
          <Field label="Confirm PIN"><input type="password" inputMode="numeric" maxLength={4} value={form.pin_confirmation} onChange={(e) => setForm({ ...form, pin_confirmation: e.target.value.replace(/\D/g, '').slice(0, 4) })} required className="input tracking-[0.4em]" placeholder="••••" /></Field>
        </div>
        {error && <p className="rounded-lg bg-danger/5 px-3 py-2 text-[10px] text-danger">{error}</p>}
      </form>
    </Modal>
  )
}
