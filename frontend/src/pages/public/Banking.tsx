import { Link } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Banknote, CheckCircle2, CreditCard, Landmark,
  PiggyBank, ReceiptText, Send, ShieldCheck, Wallet,
} from 'lucide-react'
import { Badge, Callout, LinkButton } from '../../components/UI'
import { PageShell } from './PublicPages'

const services = [
  {
    icon: Wallet,
    title: 'Everyday account',
    copy: 'A sandbox wallet with a clear account number, available balance and a full transaction history.',
    points: ['Instant account opening in sandbox', 'Copy-ready account details', 'Monthly money in and money out'],
    status: 'Sandbox live',
  },
  {
    icon: Banknote,
    title: 'Deposits',
    copy: 'Add sandbox funds and see exactly when a deposit is recorded. Live deposits will credit only after a verified partner notification.',
    points: ['Idempotent posting', 'Receipt and balance update', 'No screenshot-based crediting'],
    status: 'Sandbox live',
  },
  {
    icon: Send,
    title: 'Transfers',
    copy: 'Send to another Budget S Bank sandbox account with recipient lookup, saved beneficiaries and duplicate protection.',
    points: ['Name lookup before sending', 'Idempotency keys', 'Instant internal settlement'],
    status: 'Sandbox live',
  },
  {
    icon: ArrowUpRight,
    title: 'Withdrawals',
    copy: 'Move sandbox funds out with limit checks, a clear destination and an auditable record.',
    points: ['Daily and monthly limits', 'Insufficient-funds protection', 'Reversal-ready records'],
    status: 'Sandbox live',
  },
  {
    icon: PiggyBank,
    title: 'Savings',
    copy: 'Fund a goal directly from your wallet and move money back when you need it. Savings sit in a separate liability account.',
    points: ['Goal progress from confirmed funds', 'Separate savings ledger', 'No guaranteed-return claims'],
    status: 'Sandbox live',
  },
  {
    icon: ReceiptText,
    title: 'Loans',
    copy: 'Apply, track your schedule and repay an active loan straight from your wallet.',
    points: ['Existing pricing and approval workflow', 'Wallet repayment with receipt', 'Immutable repayment history'],
    status: 'Simulation verified',
  },
  {
    icon: Landmark,
    title: 'Statements',
    copy: 'Download a dated statement with opening balance, closing balance and every transaction in between.',
    points: ['CSV download', 'Server-calculated totals', 'Audit-friendly references'],
    status: 'Sandbox live',
  },
  {
    icon: CreditCard,
    title: 'Cards',
    copy: 'Planned virtual and physical cards through an authorised issuer. Not simulated or enabled.',
    points: ['Requires issuer programme', 'Freeze and limits planned', 'No fake card numbers'],
    status: 'Partner required',
  },
]

export function BankingServicesPage() {
  return (
    <PageShell>
      <div className="grid items-end gap-8 lg:grid-cols-[1.15fr_.85fr]">
        <div>
          <Badge tone="gold" dot>Sandbox banking</Badge>
          <h1 className="display mt-5 text-[clamp(2.6rem,5vw,4.4rem)] leading-[0.94]">
            Banking for<br /><span className="italic text-emerald">everyday money.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[13.5px] leading-7 text-muted">
            Accounts, deposits, transfers, withdrawals, savings, statements and loan repayment in one place. The full journey works today with sandbox funds; live banking switches on when a licensed bank partner is connected.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <LinkButton to="/register" variant="dark">Open an account <ArrowRight className="h-3.5 w-3.5" /></LinkButton>
            <LinkButton to="/login" variant="outline">Sign in to Money</LinkButton>
          </div>
        </div>

        <div className="rounded-2xl border bg-paper p-5 shadow-sm">
          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-muted">Why it is different</p>
          <ul className="mt-4 space-y-3">
            {[
              ['Sandbox first', 'Test every flow before real money is connected.'],
              ['Double-entry ledger', 'Every wallet movement posts balanced journal lines.'],
              ['Idempotent writes', 'Retries cannot duplicate a transfer or repayment.'],
              ['Partner-ready', 'The licensed bank adapter plugs into the same services.'],
            ].map(([title, copy]) => (
              <li key={title} className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald" />
                <div><p className="text-[11.5px] font-bold">{title}</p><p className="mt-0.5 text-[10px] leading-4 text-muted">{copy}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-10">
        <Callout tone="warning" title="Sandbox only — not real money">
          Balances shown in the app are test funds. Budget S Bank does not hold customer money or issue real bank accounts yet. Live deposits, external transfers and withdrawals require an authorised banking partner. Budget S Bank is a trading name of Budget Save International Limited; neither is a licensed bank.
        </Callout>
      </div>

      <div className="mt-10 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">The service list</p>
          <h2 className="display mt-3 text-[2rem] leading-none">What you can use</h2>
        </div>
        <p className="max-w-sm text-[10.5px] leading-5 text-muted">Every “sandbox live” service is fully working inside the app. “Partner required” services are designed but deliberately disabled.</p>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {services.map((service) => (
          <article key={service.title} className="surface flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-soft text-emerald"><service.icon className="h-4.5 w-4.5" /></span>
              <span className={`rounded-full px-2 py-1 text-[8px] font-bold uppercase tracking-[0.1em] ${service.status === 'Partner required' ? 'bg-gold-soft text-[#8a6500]' : 'bg-emerald-soft text-emerald'}`}>{service.status}</span>
            </div>
            <h3 className="mt-4 text-[13px] font-bold">{service.title}</h3>
            <p className="mt-1.5 text-[10px] leading-5 text-muted">{service.copy}</p>
            <ul className="mt-3 space-y-1.5 border-t pt-3">
              {service.points.map((point) => <li key={point} className="flex items-start gap-1.5 text-[9px] leading-4 text-muted"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold" />{point}</li>)}
            </ul>
          </article>
        ))}
      </div>

      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <section className="surface p-6">
          <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald" /><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald">Available today in sandbox</p></div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {['Open a wallet', 'Add test funds', 'Send to another customer', 'Withdraw sandbox funds', 'Fund a savings goal', 'Repay a loan', 'Download a statement', 'View every transaction'].map((item) => (
              <li key={item} className="flex items-center gap-2 rounded-lg bg-cream px-3 py-2 text-[10px] font-semibold"><CheckCircle2 className="h-3 w-3 text-emerald" />{item}</li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border bg-ink p-6 text-white">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold">Requires a licensed partner</p>
          <ul className="mt-4 space-y-2 text-[10.5px] text-white/60">
            {['Real bank account numbers', 'Real deposits and settlement', 'External bank transfers', 'Card issuance', 'Partner-confirmed statements', 'Live dispute and chargeback rights'].map((item) => (
              <li key={item} className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-gold" />{item}</li>
            ))}
          </ul>
          <Link to="/about" className="mt-5 inline-flex items-center gap-2 text-[10.5px] font-bold text-gold">Read our regulatory position <ArrowUpRight className="h-3.5 w-3.5" /></Link>
        </section>
      </div>

      <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border bg-paper p-6 sm:flex-row">
        <div><p className="text-[13px] font-bold">Already have a Budget S Bank account?</p><p className="mt-1 text-[10.5px] text-muted">Open Money to add funds, send, withdraw, save or repay.</p></div>
        <LinkButton to="/portal/money" variant="dark">Go to Money <ArrowRight className="h-3.5 w-3.5" /></LinkButton>
      </div>
    </PageShell>
  )
}
