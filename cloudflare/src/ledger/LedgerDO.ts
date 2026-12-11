import { DurableObject } from 'cloudflare:workers'

type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense'
type NormalBalance = 'debit' | 'credit'
type Direction = 'debit' | 'credit'

interface AccountRow {
  id: string
  owner_type: string
  owner_id: string
  code: string
  name: string
  type: AccountType
  normal_balance: NormalBalance
  currency: string
  created_at: string
}

interface LineInput {
  account_id: string
  direction: Direction
  amount_kobo: number
  memo?: string
}

interface PostInput {
  idempotency_key: string
  reference?: string
  type: string
  description: string
  lines: LineInput[]
  metadata?: Record<string, unknown>
  reverses_entry_id?: string | null
}

const TYPES: Record<AccountType, NormalBalance> = {
  asset: 'debit',
  liability: 'credit',
  equity: 'credit',
  income: 'credit',
  expense: 'debit',
}

const now = () => new Date().toISOString()
const uid = () => crypto.randomUUID()

/**
 * Authoritative NGN ledger.
 *
 * Durable Objects are single-threaded and SQLite-backed, so every posting is
 * serialized and atomic. Amounts are integer kobo; no floating point is used.
 */
export class LedgerDO extends DurableObject {
  private sql: any
  private state: any

  constructor(ctx: any, env: any) {
    super(ctx, env)
    this.state = ctx
    this.sql = ctx.storage.sql
    this.init()
  }

  private init() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        owner_type TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
        normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit','credit')),
        currency TEXT NOT NULL DEFAULT 'NGN',
        created_at TEXT NOT NULL,
        UNIQUE (owner_type, owner_id, code)
      );

      CREATE TABLE IF NOT EXISTS journal_entries (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        idempotency_key TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL,
        description TEXT NOT NULL,
        amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
        status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','reversed')),
        reverses_entry_id TEXT UNIQUE,
        metadata TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS journal_lines (
        id TEXT PRIMARY KEY,
        entry_id TEXT NOT NULL,
        account_id TEXT NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('debit','credit')),
        amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
        memo TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (entry_id) REFERENCES journal_entries(id),
        FOREIGN KEY (account_id) REFERENCES accounts(id)
      );

      CREATE TABLE IF NOT EXISTS balances (
        account_id TEXT PRIMARY KEY,
        debit_kobo INTEGER NOT NULL DEFAULT 0 CHECK (debit_kobo >= 0),
        credit_kobo INTEGER NOT NULL DEFAULT 0 CHECK (credit_kobo >= 0),
        FOREIGN KEY (account_id) REFERENCES accounts(id)
      );

      CREATE INDEX IF NOT EXISTS idx_lines_entry ON journal_lines(entry_id);
      CREATE INDEX IF NOT EXISTS idx_lines_account ON journal_lines(account_id);
      CREATE INDEX IF NOT EXISTS idx_entries_created ON journal_entries(created_at);
    `)
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    try {
      if (request.method === 'POST' && path === '/accounts') return this.json(this.createAccount(await request.json()))
      if (request.method === 'GET' && path === '/accounts') return this.json({ accounts: this.listAccounts() })
      if (request.method === 'GET' && /^\/accounts\/[^/]+\/balance$/.test(path)) {
        return this.json(this.balance(decodeURIComponent(path.split('/')[2])))
      }
      if (request.method === 'POST' && path === '/post') return this.json(this.post(await request.json() as PostInput))
      if (request.method === 'POST' && path === '/transfer') return this.json(this.transfer(await request.json()))
      if (request.method === 'POST' && path === '/reverse') return this.json(this.reverse(await request.json()))
      if (request.method === 'GET' && path === '/trial-balance') return this.json(this.trialBalance())
      if (request.method === 'GET' && /^\/entries\/[^/]+$/.test(path)) {
        return this.json(this.getEntry(decodeURIComponent(path.split('/')[2])))
      }
      return this.json({ error: 'not_found' }, 404)
    } catch (error: any) {
      return this.json({ error: error?.message ?? 'ledger_error' }, error?.status ?? 400)
    }
  }

  private createAccount(input: any) {
    const type = input.type as AccountType
    if (!TYPES[type]) throw this.bad('invalid_account_type')
    const normal = (input.normal_balance ?? TYPES[type]) as NormalBalance
    if (normal !== TYPES[type]) throw this.bad('normal_balance_mismatch')

    const id = String(input.id ?? uid())
    const ownerType = String(input.owner_type ?? 'platform')
    const ownerId = String(input.owner_id ?? 'platform')
    const code = String(input.code ?? '').trim()
    const name = String(input.name ?? '').trim()
    const currency = String(input.currency ?? 'NGN').toUpperCase()
    if (!code || !name) throw this.bad('code_and_name_required')

    const existing = this.sql.exec('SELECT * FROM accounts WHERE id = ?', id).toArray()[0] as AccountRow | undefined
    if (existing) return { account: existing, duplicate: true }

    this.sql.exec(
      'INSERT INTO accounts (id, owner_type, owner_id, code, name, type, normal_balance, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, ownerType, ownerId, code, name, type, normal, currency, now(),
    )
    this.sql.exec('INSERT INTO balances (account_id, debit_kobo, credit_kobo) VALUES (?, 0, 0)', id)
    return { account: this.account(id), duplicate: false }
  }

  private post(input: PostInput) {
    return this.postInternal(input)
  }

  private postInternal(input: PostInput) {
    const idempotency = String(input.idempotency_key ?? '').trim()
    if (!idempotency) throw this.bad('idempotency_key_required')
    if (!Array.isArray(input.lines) || input.lines.length < 2) throw this.bad('at_least_two_lines_required')

    const duplicate = this.sql.exec('SELECT * FROM journal_entries WHERE idempotency_key = ?', idempotency).toArray()[0] as any
    if (duplicate) return { entry: this.getEntry(duplicate.id).entry, duplicate: true }

    let debit = 0
    let credit = 0
    const lines = input.lines.map((line) => {
      const amount = Number(line.amount_kobo)
      if (!Number.isSafeInteger(amount) || amount <= 0) throw this.bad('amount_must_be_positive_integer_kobo')
      if (line.direction !== 'debit' && line.direction !== 'credit') throw this.bad('invalid_direction')
      const account = this.account(String(line.account_id))
      if (!account) throw this.bad('unknown_account')
      if (account.currency !== (input.lines[0] ? this.account(input.lines[0].account_id).currency : 'NGN')) throw this.bad('currency_mismatch')
      if (line.direction === 'debit') debit += amount
      else credit += amount
      return { ...line, amount_kobo: amount, memo: line.memo ?? input.description }
    })
    if (debit !== credit) throw this.bad('entry_not_balanced')
    if (debit <= 0) throw this.bad('entry_must_be_greater_than_zero')

    const entryId = uid()
    const reference = String(input.reference ?? `JE-${Date.now()}-${entryId.slice(0, 8)}`)
    const createdAt = now()

    this.state.storage.transactionSync(() => {
      this.sql.exec(
        'INSERT INTO journal_entries (id, reference, idempotency_key, type, description, amount_kobo, status, reverses_entry_id, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        entryId, reference, idempotency, String(input.type ?? 'journal'), String(input.description ?? 'Journal entry'),
        debit, 'posted', input.reverses_entry_id ?? null, input.metadata ? JSON.stringify(input.metadata) : null, createdAt,
      )

      for (const line of lines) {
        this.sql.exec(
          'INSERT INTO journal_lines (id, entry_id, account_id, direction, amount_kobo, memo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          uid(), entryId, line.account_id, line.direction, line.amount_kobo, line.memo ?? null, createdAt,
        )
        const account = this.account(line.account_id)
        const balances = this.sql.exec('SELECT debit_kobo, credit_kobo FROM balances WHERE account_id = ?', line.account_id).one() as any
        const nextDebit = Number(balances.debit_kobo) + (line.direction === 'debit' ? line.amount_kobo : 0)
        const nextCredit = Number(balances.credit_kobo) + (line.direction === 'credit' ? line.amount_kobo : 0)
        const normal = account.normal_balance === 'debit' ? nextDebit - nextCredit : nextCredit - nextDebit
        if ((account.type === 'asset' || account.type === 'liability' || account.type === 'equity') && normal < 0) {
          throw this.bad('insufficient_funds')
        }
        this.sql.exec('UPDATE balances SET debit_kobo = ?, credit_kobo = ? WHERE account_id = ?', nextDebit, nextCredit, line.account_id)
      }
    })

    return { entry: this.getEntry(entryId).entry, duplicate: false }
  }

  private transfer(input: any) {
    const from = String(input.from_account_id ?? '')
    const to = String(input.to_account_id ?? '')
    const amount = Number(input.amount_kobo)
    if (!from || !to || from === to) throw this.bad('invalid_transfer_accounts')
    if (!Number.isSafeInteger(amount) || amount <= 0) throw this.bad('amount_must_be_positive_integer_kobo')
    return this.postInternal({
      idempotency_key: String(input.idempotency_key ?? ''),
      reference: input.reference,
      type: 'transfer',
      description: input.description ?? 'Internal transfer',
      lines: [
        { account_id: from, direction: 'debit', amount_kobo: amount, memo: 'Transfer out' },
        { account_id: to, direction: 'credit', amount_kobo: amount, memo: 'Transfer in' },
      ],
      metadata: input.metadata,
    })
  }

  private reverse(input: any) {
    const entryId = String(input.entry_id ?? '')
    const idempotency = String(input.idempotency_key ?? '')
    if (!entryId || !idempotency) throw this.bad('entry_and_idempotency_required')
    const existing = this.sql.exec('SELECT * FROM journal_entries WHERE reverses_entry_id = ?', entryId).toArray()[0]
    if (existing) return { entry: this.getEntry(existing.id).entry, duplicate: true }
    const entry = this.getEntry(entryId).entry
    if (!entry) throw this.bad('entry_not_found')
    if (entry.reverses_entry_id) throw this.bad('cannot_reverse_a_reversal')

    return this.postInternal({
      idempotency_key: idempotency,
      type: 'reversal',
      description: input.description ?? `Reversal of ${entry.reference}`,
      reverses_entry_id: entryId,
      lines: entry.lines.map((line: any) => ({
        account_id: line.account_id,
        direction: line.direction === 'debit' ? 'credit' : 'debit',
        amount_kobo: line.amount_kobo,
        memo: `Reversal of ${entry.reference}`,
      })),
      metadata: { reverses: entry.reference },
    })
  }

  private trialBalance() {
    const accounts = this.sql.exec(`
      SELECT a.*, b.debit_kobo, b.credit_kobo
      FROM accounts a JOIN balances b ON b.account_id = a.id
      ORDER BY a.type, a.code
    `).toArray() as any[]

    let totalDebit = 0
    let totalCredit = 0
    const rows = accounts.map((row) => {
      const debit = Number(row.debit_kobo)
      const credit = Number(row.credit_kobo)
      totalDebit += debit
      totalCredit += credit
      const balance = row.normal_balance === 'debit' ? debit - credit : credit - debit
      return { ...row, balance_kobo: balance }
    })

    return {
      accounts: rows,
      total_debit_kobo: totalDebit,
      total_credit_kobo: totalCredit,
      balanced: totalDebit === totalCredit,
    }
  }

  private listAccounts() {
    return this.sql.exec('SELECT * FROM accounts ORDER BY type, code').toArray()
  }

  private balance(accountId: string) {
    const account = this.account(accountId)
    if (!account) throw this.bad('account_not_found')
    const balances = this.sql.exec('SELECT debit_kobo, credit_kobo FROM balances WHERE account_id = ?', accountId).one() as any
    const debit = Number(balances.debit_kobo)
    const credit = Number(balances.credit_kobo)
    const balance = account.normal_balance === 'debit' ? debit - credit : credit - debit
    return { account, debit_kobo: debit, credit_kobo: credit, balance_kobo: balance }
  }

  private getEntry(entryId: string) {
    const entry = this.sql.exec('SELECT * FROM journal_entries WHERE id = ?', entryId).toArray()[0] as any
    if (!entry) throw this.bad('entry_not_found')
    const lines = this.sql.exec('SELECT * FROM journal_lines WHERE entry_id = ? ORDER BY created_at, id', entryId).toArray()
    return { entry: { ...entry, metadata: entry.metadata ? JSON.parse(entry.metadata) : null, lines } }
  }

  private account(id: string): AccountRow {
    return this.sql.exec('SELECT * FROM accounts WHERE id = ?', id).toArray()[0] as AccountRow
  }

  private bad(message: string): Error & { status: number } {
    const error = new Error(message) as Error & { status: number }
    error.status = 400
    return error
  }

  private json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
  }
}
