import { LedgerDO } from './ledger/LedgerDO'
import type { Env } from './http'
import { cors, json } from './http'
import { csrfCookieToken } from './auth/session'
import {
  acceptApplication, application, applications, loan, loans, payments, publicQuote, settlement,
  storeApplication,
} from './routes/loans'
import {
  application as adminApplication, applications as adminApplications, approveApplication, disburse as disburseLoan,
  loan as adminLoan, loans as adminLoans, rejectApplication, repay as repayLoan,
} from './routes/admin-loans'
import { verifyKyc } from './routes/staging'
import { fundGoal, goal as savingsGoal, goals as savingsGoals, storeGoal, updateStatus as updateSavingsStatus, withdrawGoal } from './routes/savings'
import { bootstrapLedger } from './routes/bootstrap'
import {
  beneficiaries, dashboard as bankingDashboard, deposit, destroyBeneficiary, pinStatus,
  setPin, statement, statementDownload, storeBeneficiary, transactions as bankingTransactions,
  transfer as bankingTransfer, withdraw,
} from './routes/banking'
import {
  adminPing, customerProfile, kycStatus, login, logout, me, register, staffLogin,
  submitKycIdentity, updateProfile,
} from './routes/auth'

export { LedgerDO }

function requireToken(request: Request, env: Env): Response | null {
  if (!env.STAGING_TOKEN) return json({ error: 'staging_token_not_configured' }, 503, request)
  if (request.headers.get('x-staging-token') !== env.STAGING_TOKEN) return json({ error: 'unauthorized' }, 401, request)
  return null
}

async function publicConfig(env: Env, request: Request): Promise<Response> {
  let stored: any = null
  try {
    stored = await env.DB.prepare("SELECT value FROM system_settings WHERE key = 'public_config'").first()
  } catch {
    stored = null
  }
  if (stored?.value) {
    try {
      return json(JSON.parse(String(stored.value)), 200, request)
    } catch {
      // fall through
    }
  }

  return json({
    brand: {
      name: 'Budget S',
      legal_name: 'Budget Save International Limited',
      tagline: 'Banking that moves with you.',
      support_email: '',
      support_phone: '',
      address: '',
    },
    regulatory: {
      simulation_mode: true,
      status: 'simulation',
      notice: 'Budget Save is not a licensed bank or deposit-taking institution. Live disbursement is disabled.',
    },
    limits: { min_principal: 10000, max_principal: 50000000, min_months: 1, max_months: 60 },
  }, 200, request)
}

async function publicProducts(env: Env, request: Request): Promise<Response> {
  try {
    const rows = await env.DB.prepare(
      'SELECT id, name, slug, category, description, min_amount, max_amount, min_duration_months, max_duration_months, monthly_interest_rate, is_active FROM loan_products WHERE is_active = 1 ORDER BY id',
    ).all()
    return json({ data: rows.results ?? [] }, 200, request)
  } catch {
    return json({ data: [] }, 200, request)
  }
}

async function ledger(request: Request, env: Env): Promise<Response> {
  const auth = requireToken(request, env)
  if (auth) return auth

  const url = new URL(request.url)
  const path = url.pathname.replace(/^\/api\/ledger/, '') || '/'
  const stub = env.LEDGER.get(env.LEDGER.idFromName('NGN'))
  const target = new URL(request.url)
  target.pathname = path

  const upstream = await stub.fetch(new Request(target.toString(), {
    method: request.method,
    headers: { 'content-type': 'application/json' },
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text(),
  }))

  const headers = cors(request)
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  return new Response(upstream.body, { status: upstream.status, headers })
}

async function health(env: Env, request: Request): Promise<Response> {
  let database = 'unknown'
  try {
    await env.DB.prepare('SELECT 1').first()
    database = 'ok'
  } catch {
    database = 'error'
  }

  return json({
    status: 'ok',
    service: 'bsave-cloudflare-staging',
    environment: env.ENVIRONMENT ?? 'staging',
    database,
    ledger: 'durable-object',
    time: new Date().toISOString(),
  }, 200, request)
}

function csrfResponse(request: Request): Response {
  const headers = cors(request)
  headers.set('cache-control', 'no-store')
  for (const cookie of csrfCookieToken(request)) headers.append('set-cookie', cookie)
  return new Response(null, { status: 204, headers })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) })

    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const method = request.method

    if (path === '/health' || path === '/up') return health(env, request)
    if (path === '/api/public/config') return publicConfig(env, request)
    if (path === '/api/public/products') return publicProducts(env, request)
    if (path === '/api/public/quote' && method === 'GET') return publicQuote(env, request)
    if (path === '/sanctum/csrf-cookie' && method === 'GET') return csrfResponse(request)

    if (path === '/api/auth/login' && method === 'POST') return login(env, request)
    if (path === '/api/auth/staff/login' && method === 'POST') return staffLogin(env, request)
    if (path === '/api/auth/register' && method === 'POST') return register(env, request)
    if (path === '/api/auth/me' && method === 'GET') return me(env, request)
    if (path === '/api/auth/logout' && method === 'POST') return logout(env, request)

    if (path === '/api/customer/profile' && method === 'GET') return customerProfile(env, request)
    if (path === '/api/customer/profile' && (method === 'PUT' || method === 'PATCH')) return updateProfile(env, request)
    if (path === '/api/customer/kyc' && method === 'GET') return kycStatus(env, request)
    if (path === '/api/customer/kyc/identity' && method === 'GET') return kycStatus(env, request)
    if (path === '/api/customer/kyc/identity' && method === 'POST') return submitKycIdentity(env, request)

    if (path === '/api/customer/banking' && method === 'GET') return bankingDashboard(env, request)
    if (path === '/api/customer/banking/transactions' && method === 'GET') return bankingTransactions(env, request)
    if (path === '/api/customer/banking/statement/download' && method === 'GET') return statementDownload(env, request)
    if (path === '/api/customer/banking/statement' && method === 'GET') return statement(env, request)
    if (path === '/api/customer/banking/pin' && method === 'GET') return pinStatus(env, request)
    if (path === '/api/customer/banking/pin' && method === 'POST') return setPin(env, request)
    if (path === '/api/customer/banking/deposit' && method === 'POST') return deposit(env, request)
    if (path === '/api/customer/banking/withdraw' && method === 'POST') return withdraw(env, request)
    if (path === '/api/customer/banking/transfer' && method === 'POST') return bankingTransfer(env, request)
    if (path === '/api/customer/banking/beneficiaries' && method === 'GET') return beneficiaries(env, request)
    if (path === '/api/customer/banking/beneficiaries' && method === 'POST') return storeBeneficiary(env, request)
    if (path.startsWith('/api/customer/banking/beneficiaries/') && method === 'DELETE') {
      return destroyBeneficiary(env, request, decodeURIComponent(path.split('/').pop() ?? ''))
    }
    if (path.match(/^\/api\/customer\/banking\/savings-goals\/\d+\/fund$/) && method === 'POST') {
      return fundGoal(env, request, path.split('/')[5])
    }
    if (path.match(/^\/api\/customer\/banking\/savings-goals\/\d+\/withdraw$/) && method === 'POST') {
      return withdrawGoal(env, request, path.split('/')[5])
    }

    if (path === '/api/customer/applications' && method === 'GET') return applications(env, request)
    if (path === '/api/customer/applications' && method === 'POST') return storeApplication(env, request)
    if (path.match(/^\/api\/customer\/applications\/\d+\/accept$/) && method === 'POST') return acceptApplication(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/applications\/\d+$/) && method === 'GET') return application(env, request, path.split('/')[4])

    if (path === '/api/customer/loans' && method === 'GET') return loans(env, request)
    if (path.match(/^\/api\/customer\/loans\/\d+\/settlement$/) && method === 'GET') return settlement(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/loans\/\d+$/) && method === 'GET') return loan(env, request, path.split('/')[4])
    if (path === '/api/customer/payments' && method === 'GET') return payments(env, request)

    if (path === '/api/customer/savings-goals' && method === 'GET') return savingsGoals(env, request)
    if (path === '/api/customer/savings-goals' && method === 'POST') return storeGoal(env, request)
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/status$/) && method === 'POST') return updateSavingsStatus(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+$/) && method === 'GET') return savingsGoal(env, request, path.split('/')[4])

    if (path === '/api/admin/ping' && method === 'GET') return adminPing(env, request)
    if (path === '/api/admin/applications' && method === 'GET') return adminApplications(env, request)
    if (path.match(/^\/api\/admin\/applications\/\d+\/approve$/) && method === 'POST') return approveApplication(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/applications\/\d+\/reject$/) && method === 'POST') return rejectApplication(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/applications\/\d+$/) && method === 'GET') return adminApplication(env, request, path.split('/')[4])
    if (path === '/api/admin/loans' && method === 'GET') return adminLoans(env, request)
    if (path.match(/^\/api\/admin\/loans\/\d+\/disburse$/) && method === 'POST') return disburseLoan(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/loans\/\d+$/) && method === 'GET') return adminLoan(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/loans\/\d+\/repay$/) && method === 'POST') return repayLoan(env, request, path.split('/')[4])
    if (path === '/api/staging/bootstrap-ledger' && method === 'POST') return bootstrapLedger(env, request)
    if (path.match(/^\/api\/staging\/customers\/\d+\/kyc\/verify$/) && method === 'POST') return verifyKyc(env, request, path.split('/')[4])

    if (path.startsWith('/api/ledger')) return ledger(request, env)

    return json({ error: 'not_found', path }, 404, request)
  },

  async queue(batch: MessageBatch, _env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        console.log('bsave.event', JSON.stringify({ id: message.id, body: message.body }))
        message.ack()
      } catch {
        message.retry()
      }
    }
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const now = new Date().toISOString()
    try {
      await env.DB.prepare('DELETE FROM worker_sessions WHERE expires_at < ? OR revoked_at IS NOT NULL').bind(now).run()
      await env.DB.prepare('DELETE FROM worker_rate_limits WHERE window_start < ?').bind(Math.floor(Date.now() / 1000) - 3600).run()
    } catch (error) {
      console.error('bsave.scheduled.cleanup_failed', error)
    }
    console.log('bsave.scheduled', JSON.stringify({ environment: env.ENVIRONMENT ?? 'staging', time: now }))
  },
}
