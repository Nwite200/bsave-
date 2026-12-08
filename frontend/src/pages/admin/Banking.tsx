import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Landmark, ReceiptText, Scale, Wallet } from 'lucide-react'
import { api } from '../../lib/api'
import { dateTime, money, titleCase } from '../../lib/format'
import { Badge, PageHeader, PageLoader, StatCard, StatusBadge } from '../../components/UI'

interface AdminAccount {
  id: number
  account_number: string
  account_name: string
  customer_reference?: string
  ledger_balance: string
  available_balance: string
  status: string
  tier: string
  per_transaction_limit: string
  daily_out_limit: string
}

interface AdminTransaction {
  id: number
  reference: string
  account_number?: string
  type: string
  direction: string
  amount: string
  status: string
  counterparty_name?: string | null
  created_at?: string
}

interface TrialBalance {
  accounts: Array<{ code: string; name: string; type: string; debit: string; credit: string; balance: string }>
  total_debit: string
  total_credit: string
  balanced: boolean
  difference: string
}

export function AdminBankingPage() {
  const accounts = useQuery({ queryKey: ['admin-banking-accounts'], queryFn: async () => (await api.get('/admin/banking/accounts')).data.data as AdminAccount[] })
  const transactions = useQuery({ queryKey: ['admin-banking-transactions'], queryFn: async () => (await api.get('/admin/banking/transactions')).data.data as AdminTransaction[] })
  const trial = useQuery({ queryKey: ['admin-banking-trial'], queryFn: async () => (await api.get('/admin/banking/trial-balance')).data.data as TrialBalance })

  if (accounts.isLoading || transactions.isLoading || trial.isLoading || !accounts.data || !transactions.data || !trial.data) {
    return <PageLoader label="Loading banking operations" />
  }

  const walletTotal = accounts.data.reduce((sum, account) => sum + Number(account.ledger_balance), 0)

  return (
    <div>
      <PageHeader
        title="Banking operations"
        copy="Sandbox accounts, wallet transactions and the double-entry trial balance."
        badge={<Badge tone="gold" dot>Sandbox only</Badge>}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Customer wallets" value={accounts.data.length} hint="Open sandbox accounts" icon={<Wallet className="h-4 w-4" />} />
        <StatCard label="Wallet balances" value={money(walletTotal)} hint="Total ledger balances" icon={<Landmark className="h-4 w-4" />} tone="green" />
        <StatCard label="Trial balance" value={trial.data.balanced ? 'Balanced' : 'Out'} hint={`Difference ${money(trial.data.difference)}`} icon={<Scale className="h-4 w-4" />} tone={trial.data.balanced ? 'green' : 'red'} />
        <StatCard label="Transactions" value={transactions.data.length} hint="Latest 100" icon={<ReceiptText className="h-4 w-4" />} tone="gold" />
      </div>

      <div className={`mt-4 flex items-start gap-2.5 rounded-xl border p-4 text-[10.5px] ${trial.data.balanced ? 'border-emerald/20 bg-emerald-soft/40 text-emerald-deep' : 'border-danger/20 bg-danger/5 text-danger'}`}>
        {trial.data.balanced ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
        <div>
          <p className="font-bold">{trial.data.balanced ? 'Ledger is balanced' : 'Ledger is not balanced'}</p>
          <p className="mt-0.5 opacity-80">Total debits {money(trial.data.total_debit)} · total credits {money(trial.data.total_credit)} · difference {money(trial.data.difference)}.</p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <section className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Trial balance</p><Badge tone={trial.data.balanced ? 'green' : 'red'}>{trial.data.accounts.length} accounts</Badge></div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-cream/60 text-[8.5px] uppercase tracking-[0.1em] text-muted"><tr><th className="px-4 py-2.5">Code</th><th className="px-4 py-2.5">Account</th><th className="px-4 py-2.5 text-right">Debit</th><th className="px-4 py-2.5 text-right">Credit</th><th className="px-4 py-2.5 text-right">Balance</th></tr></thead>
              <tbody className="divide-y">
                {trial.data.accounts.map((account) => (
                  <tr key={account.code}>
                    <td className="px-4 py-2.5 font-mono text-muted">{account.code}</td>
                    <td className="px-4 py-2.5"><p className="font-semibold">{account.name}</p><p className="text-[8px] text-muted">{titleCase(account.type)}</p></td>
                    <td className="px-4 py-2.5 text-right">{money(account.debit)}</td>
                    <td className="px-4 py-2.5 text-right">{money(account.credit)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{money(account.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Customer wallets</p><span className="text-[9px] text-muted">{accounts.data.length} accounts</span></div>
          <div className="max-h-[360px] overflow-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="sticky top-0 bg-cream/90 text-[8.5px] uppercase tracking-[0.1em] text-muted backdrop-blur"><tr><th className="px-4 py-2.5">Account</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-right">Balance</th><th className="px-4 py-2.5 text-right">Daily limit</th></tr></thead>
              <tbody className="divide-y">
                {accounts.data.map((account) => (
                  <tr key={account.id}>
                    <td className="px-4 py-2.5"><p className="font-mono font-semibold">{account.account_number}</p><p className="text-[8px] text-muted">{account.account_name} · {account.customer_reference}</p></td>
                    <td className="px-4 py-2.5"><StatusBadge status={account.status} /></td>
                    <td className="px-4 py-2.5 text-right font-semibold">{money(account.ledger_balance)}</td>
                    <td className="px-4 py-2.5 text-right text-muted">{money(account.daily_out_limit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="surface mt-4 overflow-hidden">
        <div className="flex items-center justify-between border-b px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.13em]">Recent wallet transactions</p><span className="text-[9px] text-muted">Latest 100</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[10px]">
            <thead className="bg-cream/60 text-[8.5px] uppercase tracking-[0.1em] text-muted"><tr><th className="px-4 py-2.5">Reference</th><th className="px-4 py-2.5">Account</th><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5">Counterparty</th><th className="px-4 py-2.5 text-right">Amount</th><th className="px-4 py-2.5">When</th></tr></thead>
            <tbody className="divide-y">
              {transactions.data.map((transaction) => (
                <tr key={transaction.id}>
                  <td className="px-4 py-2.5 font-mono text-[8.5px]">{transaction.reference}</td>
                  <td className="px-4 py-2.5 font-mono text-[8.5px]">{transaction.account_number}</td>
                  <td className="px-4 py-2.5">{titleCase(transaction.type)}</td>
                  <td className="px-4 py-2.5 text-muted">{transaction.counterparty_name ?? '—'}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${transaction.direction === 'credit' ? 'text-emerald' : ''}`}>{transaction.direction === 'credit' ? '+' : '−'}{money(transaction.amount)}</td>
                  <td className="px-4 py-2.5 text-[8.5px] text-muted">{dateTime(transaction.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
