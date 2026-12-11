import { LedgerDO } from './ledger/LedgerDO'
import type { Env } from './http'
import { cors, json } from './http'
import { csrfCookieToken } from './auth/session'
import {
  acceptApplication, application, applications, cancelApplication, loan, loans, payments, publicQuote,
  receipt as paymentReceipt, settlement, storeApplication,
} from './routes/loans'
import {
  application as adminApplication, applications as adminApplications, approveApplication, disburse as disburseLoan,
  loan as adminLoan, loans as adminLoans, refundDeposit, rejectApplication, repay as repayLoan, reversePayment,
} from './routes/admin-loans'
import { verifyKyc } from './routes/staging'
import {
  contact as publicContact, complaint as publicComplaint, quote as publicQuotePost, faqs as publicFaqs,
} from './routes/public'
import {
  face as kycFace, storeAddress, updateAddress, storeBusiness, storeGuarantor,
} from './routes/onboarding'
import { index as notificationsIndex, read as notificationRead, readAll as notificationsReadAll } from './routes/notifications'
import {
  downloadAdmin as downloadAdminDocument, downloadOwn as downloadOwnDocument, listDocuments,
  reviewDocument, uploadDocument,
} from './routes/documents'
import {
  advanceVip, alatpayWallets, ajoGroups, approveAjo as approveAjoGroup, auditLogs, bankingAccounts,
  bankingTransactions as adminBankingTransactions, creditDailySavings, customer as adminCustomer, customers as adminCustomers,
  dailySavingsList, dashboard as adminDashboard, kycList, kycShow, payout as adminPayout,
  payouts as adminPayouts, portfolio, reconcilePayoutAdmin, rejectAjo as rejectAjoGroup, rejectKyc,
  syncAlatpayWallet, vipInvestments as adminVipInvestments, verifyKyc as adminVerifyKyc,
  adminTrialBalance, reconciliation, paymentsList as adminPaymentsList, collectionsSummary,
  collectionsOverdue, collectionsUpcoming, settings as adminSettings, updateSettings as adminUpdateSettings,
  products as adminProducts, storeProduct, updateProduct, toggleProduct, collectionsReport,
  securityDeposits, insurance, staff as adminStaff, storeStaff, updateStaff, updateRolePermissions,
  storeBranch, updateBranch, updateCustomer as adminUpdateCustomer, messageCustomer, leads as adminLeads,
  updateLead, communications as adminCommunications, updateTemplate, broadcast,
} from './routes/admin'
import {
  ajoIndex, billCatalog, billHistory, billShow, cardDetails, cardsIndex, createAjo, createCard, createVip,
  dailySavings, destroyCard, payBill, showVip, updateCard, validateBill, vipIndex,
} from './routes/extras'
import {
  collections as alatpayCollections, createWallet as alatpayCreateWallet, overview as alatpayOverview,
  simulateCollection as stagingAlatpayCollection, sync as alatpaySync, verifyWallet as alatpayVerifyWallet,
  webhook as alatpayWebhook,
} from './routes/alatpay'
import {
  banks as payoutBanks, config as payoutConfig, enquiry as payoutEnquiry, index as payoutIndex,
  refresh as payoutRefresh, show as payoutShow, store as payoutStore,
} from './routes/payouts'
import {
  deleteImage as deleteSavingsImage, downloadImage as downloadSavingsImage, fundGoal,
  goal as savingsGoal, goals as savingsGoals, storeGoal, summaryDownload as savingsSummaryDownload,
  updateGoal as updateSavingsGoal, updateStatus as updateSavingsStatus, uploadImage as uploadSavingsImage,
  withdrawGoal,
} from './routes/savings'
import {
  complaints as customerComplaints, storeComplaint, adminSupport, updateComplaint as adminUpdateComplaint,
} from './routes/support'
import { bootstrapLedger, repairOpenings } from './routes/bootstrap'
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
    if (path === '/api/public/quote' && method === 'POST') return publicQuotePost(env, request)
    if (path === '/api/public/contact' && method === 'POST') return publicContact(env, request)
    if (path === '/api/public/complaints' && method === 'POST') return publicComplaint(env, request)
    if (path === '/api/public/faqs' && method === 'GET') return publicFaqs(env, request)
    if (path === '/sanctum/csrf-cookie' && method === 'GET') return csrfResponse(request)
    if (path === '/api/webhooks/alatpay' && method === 'POST') return alatpayWebhook(env, request)

    if (path === '/api/auth/login' && method === 'POST') return login(env, request)
    if (path === '/api/auth/staff/login' && method === 'POST') return staffLogin(env, request)
    if (path === '/api/auth/register' && method === 'POST') return register(env, request)
    if (path === '/api/auth/me' && method === 'GET') return me(env, request)
    if (path === '/api/user' && method === 'GET') return me(env, request)
    if (path === '/api/auth/logout' && method === 'POST') return logout(env, request)

    if (path === '/api/notifications' && method === 'GET') return notificationsIndex(env, request)
    if (path === '/api/notifications/read-all' && method === 'POST') return notificationsReadAll(env, request)
    if (path.match(/^\/api\/notifications\/[^/]+\/read$/) && method === 'POST') return notificationRead(env, request, decodeURIComponent(path.split('/')[3]))

    if (path === '/api/customer/profile' && method === 'GET') return customerProfile(env, request)
    if (path === '/api/customer/profile' && (method === 'PUT' || method === 'PATCH')) return updateProfile(env, request)
    if (path === '/api/customer/kyc' && method === 'GET') return kycStatus(env, request)
    if (path === '/api/customer/kyc/identity' && method === 'GET') return kycStatus(env, request)
    if (path === '/api/customer/kyc/identity' && method === 'POST') return submitKycIdentity(env, request)
    if (path === '/api/customer/kyc/submit' && method === 'POST') return submitKycIdentity(env, request)
    if (path === '/api/customer/documents' && method === 'GET') return listDocuments(env, request)
    if (path === '/api/customer/documents' && method === 'POST') return uploadDocument(env, request)
    if (path === '/api/customer/addresses' && method === 'POST') return storeAddress(env, request)
    if (path.match(/^\/api\/customer\/addresses\/\d+$/) && method === 'PUT') return updateAddress(env, request, path.split('/')[4])
    if (path === '/api/customer/businesses' && method === 'POST') return storeBusiness(env, request)
    if (path === '/api/customer/guarantors' && method === 'POST') return storeGuarantor(env, request)
    if (path === '/api/customer/kyc/face' && method === 'POST') return kycFace(env, request)
    if (path.match(/^\/api\/customer\/documents\/\d+\/download$/) && method === 'GET') return downloadOwnDocument(env, request, path.split('/')[4])

    if (path === '/api/customer/dashboard' && method === 'GET') return bankingDashboard(env, request)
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
    if (path.match(/^\/api\/customer\/applications\/\d+\/cancel$/) && method === 'POST') return cancelApplication(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/applications\/\d+$/) && method === 'GET') return application(env, request, path.split('/')[4])

    if (path === '/api/customer/loans' && method === 'GET') return loans(env, request)
    if (path.match(/^\/api\/customer\/loans\/\d+\/settlement$/) && method === 'GET') return settlement(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/loans\/\d+$/) && method === 'GET') return loan(env, request, path.split('/')[4])
    if (path === '/api/customer/payments' && method === 'GET') return payments(env, request)
    if (path.match(/^\/api\/customer\/payments\/\d+\/receipt$/) && method === 'GET') return paymentReceipt(env, request, path.split('/')[4])

    if (path === '/api/customer/savings-goals' && method === 'GET') return savingsGoals(env, request)
    if (path === '/api/customer/savings-goals' && method === 'POST') return storeGoal(env, request)
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/status$/) && method === 'POST') return updateSavingsStatus(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/contributions$/) && method === 'POST') return fundGoal(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/summary$/) && method === 'GET') return savingsSummaryDownload(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/images$/) && method === 'POST') return uploadSavingsImage(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/images\/\d+$/) && method === 'GET') return downloadSavingsImage(env, request, path.split('/')[4], path.split('/')[6])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+\/images\/\d+$/) && method === 'DELETE') return deleteSavingsImage(env, request, path.split('/')[4], path.split('/')[6])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+$/) && method === 'PUT') return updateSavingsGoal(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/savings-goals\/\d+$/) && method === 'GET') return savingsGoal(env, request, path.split('/')[4])

    if (path === '/api/admin/ping' && method === 'GET') return adminPing(env, request)
    if (path === '/api/admin/dashboard' && method === 'GET') return adminDashboard(env, request)

    if (path === '/api/admin/customers' && method === 'GET') return adminCustomers(env, request)
    if (path.match(/^\/api\/admin\/customers\/\d+$/) && method === 'GET') return adminCustomer(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/customers\/\d+$/) && method === 'PUT') return adminUpdateCustomer(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/customers\/\d+\/message$/) && method === 'POST') return messageCustomer(env, request, path.split('/')[4])

    if (path === '/api/admin/kyc' && method === 'GET') return kycList(env, request)
    if (path.match(/^\/api\/admin\/kyc\/\d+\/verify$/) && method === 'POST') return adminVerifyKyc(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/kyc\/\d+\/reject$/) && method === 'POST') return rejectKyc(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/kyc\/\d+$/) && method === 'GET') return kycShow(env, request, path.split('/')[4])

    if (path === '/api/admin/ajo-groups' && method === 'GET') return ajoGroups(env, request)
    if (path.match(/^\/api\/admin\/ajo-groups\/\d+\/approve$/) && method === 'POST') return approveAjoGroup(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/ajo-groups\/\d+\/reject$/) && method === 'POST') return rejectAjoGroup(env, request, path.split('/')[4])

    if (path === '/api/admin/daily-savings' && method === 'GET') return dailySavingsList(env, request)
    if (path === '/api/admin/daily-savings/credit' && method === 'POST') return creditDailySavings(env, request)

    if (path === '/api/admin/banking/accounts' && method === 'GET') return bankingAccounts(env, request)
    if (path === '/api/admin/banking/transactions' && method === 'GET') return adminBankingTransactions(env, request)
    if (path === '/api/admin/banking/trial-balance' && method === 'GET') return adminTrialBalance(env, request)

    if (path === '/api/admin/payouts' && method === 'GET') return adminPayouts(env, request)
    if (path.match(/^\/api\/admin\/payouts\/\d+\/reconcile$/) && method === 'POST') return reconcilePayoutAdmin(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/payouts\/\d+$/) && method === 'GET') return adminPayout(env, request, path.split('/')[4])

    if (path === '/api/admin/alatpay' && method === 'GET') return alatpayWallets(env, request)
    if (path.match(/^\/api\/admin\/alatpay\/wallets\/\d+\/sync$/) && method === 'POST') return syncAlatpayWallet(env, request, path.split('/')[5])

    if (path === '/api/admin/vip-investments' && method === 'GET') return adminVipInvestments(env, request)
    if (path.match(/^\/api\/admin\/vip-investments\/\d+\/advance$/) && method === 'POST') return advanceVip(env, request, path.split('/')[4])

    if (path === '/api/admin/payments' && method === 'GET') return adminPaymentsList(env, request)
    if (path.match(/^\/api\/admin\/payments\/\d+\/reverse$/) && method === 'POST') return reversePayment(env, request, path.split('/')[4])
    if (path === '/api/admin/collections/summary' && method === 'GET') return collectionsSummary(env, request)
    if (path === '/api/admin/collections/overdue' && method === 'GET') return collectionsOverdue(env, request)
    if (path === '/api/admin/collections/upcoming' && method === 'GET') return collectionsUpcoming(env, request)

    if (path === '/api/admin/reports/portfolio' && method === 'GET') return portfolio(env, request)
    if (path === '/api/admin/reports/collections' && method === 'GET') return collectionsReport(env, request)
    if (path === '/api/admin/security-deposits' && method === 'GET') return securityDeposits(env, request)
    if (path === '/api/admin/insurance' && method === 'GET') return insurance(env, request)
    if (path === '/api/admin/settings' && method === 'GET') return adminSettings(env, request)
    if (path === '/api/admin/settings' && method === 'PUT') return adminUpdateSettings(env, request)
    if (path === '/api/admin/products' && method === 'GET') return adminProducts(env, request)
    if (path === '/api/admin/products' && method === 'POST') return storeProduct(env, request)
    if (path.match(/^\/api\/admin\/products\/\d+\/toggle$/) && method === 'POST') return toggleProduct(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/products\/\d+$/) && method === 'PUT') return updateProduct(env, request, path.split('/')[4])
    if (path === '/api/admin/reports/trial-balance' && method === 'GET') return adminTrialBalance(env, request)
    if (path === '/api/admin/reconciliation' && method === 'GET') return reconciliation(env, request)
    if (path === '/api/admin/audit-logs' && method === 'GET') return auditLogs(env, request)
    if (path === '/api/admin/support' && method === 'GET') return adminSupport(env, request)
    if (path === '/api/admin/leads' && method === 'GET') return adminLeads(env, request)
    if (path.match(/^\/api\/admin\/leads\/\d+$/) && method === 'PUT') return updateLead(env, request, path.split('/')[4])
    if (path === '/api/admin/communications' && method === 'GET') return adminCommunications(env, request)
    if (path.match(/^\/api\/admin\/communications\/templates\/\d+$/) && method === 'PUT') return updateTemplate(env, request, path.split('/')[5])
    if (path === '/api/admin/communications/broadcast' && method === 'POST') return broadcast(env, request)
    if (path === '/api/admin/staff' && method === 'GET') return adminStaff(env, request)
    if (path === '/api/admin/staff' && method === 'POST') return storeStaff(env, request)
    if (path.match(/^\/api\/admin\/staff\/\d+$/) && method === 'PUT') return updateStaff(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/roles\/\d+\/permissions$/) && method === 'PUT') return updateRolePermissions(env, request, path.split('/')[4])
    if (path === '/api/admin/branches' && method === 'POST') return storeBranch(env, request)
    if (path.match(/^\/api\/admin\/branches\/\d+$/) && method === 'PUT') return updateBranch(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/support\/complaints\/\d+$/) && method === 'PUT') return adminUpdateComplaint(env, request, path.split('/')[5])
    if (path.match(/^\/api\/admin\/kyc\/documents\/\d+\/download$/) && method === 'GET') return downloadAdminDocument(env, request, path.split('/')[5])
    if (path.match(/^\/api\/admin\/kyc\/documents\/\d+\/review$/) && method === 'POST') return reviewDocument(env, request, path.split('/')[5])
    if (path === '/api/admin/applications' && method === 'GET') return adminApplications(env, request)
    if (path.match(/^\/api\/admin\/applications\/\d+\/approve$/) && method === 'POST') return approveApplication(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/applications\/\d+\/reject$/) && method === 'POST') return rejectApplication(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/applications\/\d+$/) && method === 'GET') return adminApplication(env, request, path.split('/')[4])
    if (path === '/api/admin/loans' && method === 'GET') return adminLoans(env, request)
    if (path.match(/^\/api\/admin\/loans\/\d+\/disburse$/) && method === 'POST') return disburseLoan(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/loans\/\d+\/deposit\/refund$/) && method === 'POST') return refundDeposit(env, request, path.split('/')[4])
    if (path.match(/^\/api\/admin\/loans\/\d+$/) && method === 'GET') return adminLoan(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/loans\/\d+\/repay$/) && method === 'POST') return repayLoan(env, request, path.split('/')[4])
    if (path === '/api/customer/alatpay' && method === 'GET') return alatpayOverview(env, request)
    if (path === '/api/customer/alatpay/wallet' && method === 'POST') return alatpayCreateWallet(env, request)
    if (path === '/api/customer/alatpay/wallet/verify' && method === 'POST') return alatpayVerifyWallet(env, request)
    if (path === '/api/customer/alatpay/sync' && method === 'POST') return alatpaySync(env, request)
    if (path === '/api/customer/alatpay/collections' && method === 'GET') return alatpayCollections(env, request)

    if (path === '/api/customer/payouts/config' && method === 'GET') return payoutConfig(env, request)
    if (path === '/api/customer/payouts/banks' && method === 'GET') return payoutBanks(env, request)
    if (path === '/api/customer/payouts/name-enquiry' && method === 'POST') return payoutEnquiry(env, request)
    if (path === '/api/customer/payouts' && method === 'GET') return payoutIndex(env, request)
    if (path === '/api/customer/payouts' && method === 'POST') return payoutStore(env, request)

    if (path === '/api/customer/bills/catalog' && method === 'GET') return billCatalog(env, request)
    if (path === '/api/customer/bills/validate' && method === 'POST') return validateBill(env, request)
    if (path === '/api/customer/bills/pay' && method === 'POST') return payBill(env, request)
    if (path === '/api/customer/bills/payments' && method === 'GET') return billHistory(env, request)
    if (path.match(/^\/api\/customer\/bills\/payments\/\d+$/) && method === 'GET') return billShow(env, request, path.split('/')[5])

    if (path === '/api/customer/cards' && method === 'GET') return cardsIndex(env, request)
    if (path === '/api/customer/cards' && method === 'POST') return createCard(env, request)
    if (path.match(/^\/api\/customer\/cards\/\d+\/details$/) && method === 'POST') return cardDetails(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/cards\/\d+$/) && method === 'PATCH') return updateCard(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/cards\/\d+$/) && method === 'DELETE') return destroyCard(env, request, path.split('/')[4])

    if (path === '/api/customer/vip-investments' && method === 'GET') return vipIndex(env, request)
    if (path === '/api/customer/vip-investments' && method === 'POST') return createVip(env, request)
    if (path.match(/^\/api\/customer\/vip-investments\/\d+$/) && method === 'GET') return showVip(env, request, path.split('/')[4])

    if (path === '/api/customer/ajo-groups' && method === 'GET') return ajoIndex(env, request)
    if (path === '/api/customer/ajo-groups' && method === 'POST') return createAjo(env, request)

    if (path === '/api/customer/daily-savings' && method === 'GET') return dailySavings(env, request)

    if (path === '/api/customer/complaints' && method === 'GET') return customerComplaints(env, request)
    if (path === '/api/customer/complaints' && method === 'POST') return storeComplaint(env, request)
    if (path.match(/^\/api\/customer\/payouts\/\d+\/refresh$/) && method === 'POST') return payoutRefresh(env, request, path.split('/')[4])
    if (path.match(/^\/api\/customer\/payouts\/\d+$/) && method === 'GET') return payoutShow(env, request, path.split('/')[4])

    if (path === '/api/staging/bootstrap-ledger' && method === 'POST') return bootstrapLedger(env, request)
    if (path === '/api/staging/repair-openings' && method === 'POST') return repairOpenings(env, request)
    if (path === '/api/staging/alatpay/collections' && method === 'POST') return stagingAlatpayCollection(env, request)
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
