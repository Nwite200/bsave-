type LoadingVariant = 'full' | 'compact'

type Start = (message: string, variant?: LoadingVariant) => void

let starter: Start | null = null
let stopper: (() => void) | null = null

export function registerLoadingBridge(start: Start, stop: () => void) {
  starter = start
  stopper = stop
}

export const globalLoading = {
  start(message: string, variant: LoadingVariant = 'full') {
    starter?.(message, variant)
  },
  stop() {
    stopper?.()
  },
}

export function messageForPath(pathname: string): string {
  const path = pathname.toLowerCase()
  if (path.includes('/admin/customers')) return 'Loading customer records...'
  if (path.includes('/admin/kyc')) return 'Preparing the KYC review queue...'
  if (path.includes('/admin/applications')) return 'Loading loan applications...'
  if (path.includes('/admin/loans')) return 'Loading the active loan book...'
  if (path.includes('/admin/payments')) return 'Loading repayment records...'
  if (path.includes('/admin/collections')) return 'Preparing collections...'
  if (path.includes('/admin/overdue')) return 'Finding overdue accounts...'
  if (path.includes('/admin/reports')) return 'Preparing your financial report...'
  if (path.includes('/admin/settings')) return 'Loading system settings...'
  if (path.includes('/admin/staff') || path.includes('/admin/permissions')) return 'Loading staff access controls...'
  if (path.includes('/admin/audit')) return 'Opening the audit trail...'
  if (path.includes('/admin/communications')) return 'Loading communications...'
  if (path.includes('/admin/support')) return 'Loading the support desk...'
  if (path.includes('/admin/assistant')) return 'Preparing the assistant...'
  if (path.includes('/admin')) return 'Preparing your dashboard...'
  if (path.includes('/portal/applications')) return 'Loading your applications...'
  if (path.includes('/portal/loans')) return 'Loading your loan schedule...'
  if (path.includes('/portal/repayments')) return 'Loading repayment history...'
  if (path.includes('/portal/savings')) return 'Preparing your financial goals...'
  if (path.includes('/portal/kyc')) return 'Opening your identity vault...'
  if (path.includes('/portal/notifications')) return 'Loading your notifications...'
  if (path.includes('/portal/support')) return 'Opening customer support...'
  if (path.includes('/portal/profile')) return 'Loading your profile...'
  if (path.includes('/portal')) return 'Preparing your dashboard...'
  if (path.includes('/calculator')) return 'Calculating your repayment...'
  if (path.includes('/loans')) return 'Loading loan products...'
  if (path.includes('/savings')) return 'Opening Savings & Goals...'
  if (path.includes('/how-it-works')) return 'Opening the journey...'
  if (path.includes('/eligibility')) return 'Checking eligibility guidance...'
  if (path.includes('/about')) return 'Opening Budget S Bank...'
  if (path.includes('/faq')) return 'Opening the answers...'
  if (path.includes('/contact')) return 'Opening contact...'
  if (path.includes('/support')) return 'Opening support...'
  if (path.includes('/complaints')) return 'Opening complaints...'
  if (path.includes('/login') || path.includes('/staff/login')) return 'Preparing secure access...'
  if (path.includes('/register')) return 'Preparing your account...'
  return 'Budget S Bank is working...'
}

export function messageForRequest(method: string, url: string): string | null {
  const path = url.replace(/^https?:\/\/[^/]+/, '').toLowerCase()
  const m = method.toLowerCase()
  if (path.includes('/sanctum/')) return null
  if (path.includes('/public/config') || path.includes('/public/products') || path.includes('/public/faqs') || path.includes('/public/quote')) return null
  if (path.includes('/auth/me')) return null
  if (path.includes('/ai/greeting')) return null
  if (path.includes('/admin/search')) return null
  if (path.includes('/auth/webauthn/register/options') || path.includes('/auth/webauthn/login/options')) return null

  if (path.includes('/auth/login') || path.includes('/auth/staff/login')) return 'Signing you in...'
  if (path.includes('/auth/register')) return 'Creating your account...'
  if (path.includes('/two-factor')) return 'Verifying your secure code...'
  if (path.includes('/auth/webauthn/login')) return 'Verifying your biometrics...'
  if (path.includes('/auth/webauthn/register')) return 'Enabling biometric sign-in...'
  if (path.includes('/ai/chat')) return 'Budget S Bank is thinking...'
  if (path.includes('/ai/transcribe') || path.includes('/ai/speak')) return 'Processing your voice...'
  if (path.includes('/documents')) return 'Uploading your document...'
  if (path.includes('/kyc/submit')) return 'Verifying your documents...'
  if (path.includes('/applications') && m === 'post') return 'Processing your loan application...'
  if (path.includes('/accept')) return 'Accepting your agreement...'
  if (path.includes('/savings-goals') && path.includes('/contributions')) return 'Saving your contribution plan...'
  if (path.includes('/savings-goals')) return 'Saving your financial goal...'
  if (path.includes('/complain')) return 'Submitting your request...'
  if (path.includes('/contact')) return 'Sending your message...'
  if (path.includes('/payments') || path.includes('/repayments')) return 'Recording repayment...'
  if (path.includes('/reverse')) return 'Posting the reversal...'
  if (path.includes('/approve') || path.includes('/reject')) return 'Recording the decision...'
  if (path.includes('/kyc')) return 'Updating identity verification...'
  if (path.includes('/reports/export') || path.includes('/export/')) return 'Preparing your financial report...'
  if (path.includes('/reports')) return 'Generating the report...'
  if (path.includes('/communications')) return 'Sending communications...'
  if (path.includes('/settings')) return 'Saving system settings...'
  if (path.includes('/staff') || path.includes('/permissions')) return 'Updating access controls...'
  if (path.includes('/products')) return 'Saving the loan product...'
  if (path.includes('/support')) return 'Updating support...'
  if (path.includes('/notifications')) return null

  if (m === 'get') {
    const contextual = messageForPath(path)
    return contextual !== 'Budget S Bank is working...' ? contextual : 'Budget S Bank is working...'
  }
  return 'Processing your request...'
}
