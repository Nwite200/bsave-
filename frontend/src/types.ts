export interface Role {
  id: number
  slug: string
  name: string
}

export interface Permission {
  id: number
  slug: string
  name: string
  group_name: string
}

export interface CustomerSummary {
  id: number
  first_name?: string
  last_name?: string
  reference: string
  full_name: string
  phone: string
  kyc_status: string
  phone_verified_at?: string | null
  onboarding_step?: string
}

export interface User {
  id: number
  name: string
  email: string
  phone?: string | null
  status: string
  email_verified_at?: string | null
  two_factor_enabled?: boolean
  role?: Role
  permissions: string[]
  is_admin: boolean
  branch?: { id: number; name: string; code: string } | null
  customer?: CustomerSummary | null
}

export interface Quote {
  principal: string
  duration_months: number
  interest_amount: string
  insurance_amount: string
  annual_charge_amount: string
  total_cost: string
  total_repayment: string
  security_deposit_amount: string
  monthly_instalment: string
  final_instalment: string
  net_disbursement: string
  total_cash_repayment: string
  deposit_withheld: boolean
  schedule: LoanSchedule[]
  pricing_snapshot: Record<string, unknown>
  disclosure: string
}

export interface SettlementQuote {
  principal_outstanding: string
  interest_adjustment: string
  insurance_adjustment: string
  annual_charge_adjustment: string
  settlement_amount: string
  rebate_rate: string
}

export interface LoanProduct {
  id: number
  name: string
  slug: string
  category: 'personal' | 'business'
  description?: string
  min_amount: string
  max_amount: string
  min_duration_months: number
  max_duration_months: number
  monthly_interest_rate: string
  insurance_rate: string
  annual_charge_rate: string
  security_deposit_rate: string
  requires_guarantor: boolean
  is_active: boolean
  applications_count?: number
}

export interface LoanSchedule {
  id?: number
  installment_no: number
  due_date: string
  principal_due: string
  interest_due: string
  insurance_due: string
  annual_charge_due: string
  total_due: string
  amount_paid: string
  status: string
  loan?: Loan
}

export interface LoanApplication {
  id: number
  reference: string
  customer_id: number
  customer?: Partial<Customer> & { first_name?: string; last_name?: string }
  product_name: string
  category: string
  principal: string
  duration_months: number
  purpose: string
  status: string
  is_test?: boolean
  interest_amount: string
  insurance_amount: string
  annual_charge_amount: string
  total_repayment: string
  security_deposit_amount: string
  monthly_instalment: string
  net_disbursement: string
  pricing_snapshot?: Record<string, unknown>
  created_at: string
  submitted_at?: string
  decision_at?: string
  decision_notes?: string
  rejection_reason?: string
  assigned_officer_id?: number
  officer?: { id: number; name: string }
  approvals?: Array<{ id: number; level: number; decision: string; notes?: string; decided_at: string; approver?: { name: string } }>
  loan?: Loan
  guarantor?: Guarantor
  metadata?: Record<string, unknown>
}

export interface Loan {
  id: number
  reference: string
  customer_id: number
  customer?: Partial<Customer> & { first_name?: string; last_name?: string; phone?: string }
  principal: string
  interest_amount: string
  insurance_amount: string
  annual_charge_amount: string
  total_repayment: string
  security_deposit_amount: string
  monthly_instalment: string
  amount_disbursed: string
  total_paid: string
  outstanding_balance: string
  status: string
  is_test: boolean
  environment: string
  first_due_date?: string
  maturity_date?: string
  disbursed_at?: string
  schedules?: LoanSchedule[]
  payments?: Payment[]
  securityDeposit?: SecurityDeposit
  insurance?: { id: number; policy_number?: string; premium_amount: string; cover_amount: string; status: string }
  transactions?: Array<Record<string, unknown>>
  application?: LoanApplication
  product?: LoanProduct
  created_at: string
}

export interface Payment {
  id: number
  reference: string
  receipt_number?: string
  amount: string
  method: string
  status: string
  paid_at?: string
  created_at: string
  loan?: { id?: number; reference: string; status?: string }
  customer?: CustomerSummary
  allocations?: Array<{ id: number; component: string; amount: string }>
  notes?: string
}

export interface SecurityDeposit {
  id: number
  reference: string
  amount_required: string
  amount_collected: string
  status: string
  collected_at?: string
  refunded_at?: string
  refund_reference?: string
  loan?: { reference: string }
  customer?: Partial<Customer>
}

export interface Customer {
  id: number
  reference: string
  first_name: string
  middle_name?: string
  last_name: string
  full_name?: string
  email: string
  phone: string
  date_of_birth?: string
  gender?: string
  marital_status?: string
  employment_type: string
  employer_name?: string
  job_title?: string
  monthly_income: string
  other_monthly_income?: string
  business_name?: string
  business_registration_number?: string
  business_sector?: string
  business_address?: string
  kyc_status: string
  credit_score?: number
  phone_verified_at?: string | null
  onboarding_step?: string
  next_of_kin_name?: string
  next_of_kin_phone?: string
  next_of_kin_relationship?: string
  is_blacklisted: boolean
  notes?: string
  user?: User
  branch?: { id: number; name: string }
  addresses?: CustomerAddress[]
  documents?: CustomerDocument[]
  kycRecord?: Record<string, unknown>
  applications?: LoanApplication[]
  loans?: Loan[]
  guarantors?: Guarantor[]
  businesses?: Array<Record<string, unknown>>
  savingsGoals?: SavingsGoal[]
  created_at: string
}

export interface CustomerAddress {
  id: number
  type: string
  line1: string
  line2?: string
  city: string
  state: string
  country: string
  is_primary: boolean
  verified_at?: string
}

export interface CustomerDocument {
  id: number
  type: string
  title?: string
  original_name: string
  mime_type?: string
  size: number
  status: string
  review_notes?: string
  created_at: string
}

export interface Guarantor {
  id: number
  full_name: string
  phone: string
  email?: string
  relationship: string
  occupation?: string
  employer?: string
  address?: string
  id_type?: string
  status: string
  consent_at?: string
  customer?: Partial<Customer>
}

export interface SavingsGoal {
  id: number
  reference: string
  name: string
  category: string
  target_amount: string
  contribution_amount: string
  contribution_frequency: string
  target_date: string
  status: string
  notes?: string
  property_details?: PropertyDetails
  planned_total: string
  funded_total?: string
  sandbox_balance?: string
  remaining_amount: string
  progress_percent: number
  suggested_contribution: string
  contributions?: SavingsContribution[]
  images?: SavingsGoalImage[]
  planner_only: boolean
}

export interface SavingsGoalImage {
  id: number
  caption?: string | null
  original_name: string
  mime_type: string
  size: number
  url: string
  created_at?: string | null
}

export interface SavingsContribution {
  id: number
  amount: string
  status: string
  contributed_at: string
  note?: string
}

export interface PropertyDetails {
  property_type?: string
  location?: string
  estimated_cost?: number
  agency_fee?: number
  legal_fee?: number
  survey_fee?: number
}

export interface NotificationItem {
  id: string
  type: string
  title: string
  body: string
  read_at?: string | null
  created_at: string
  data?: Record<string, unknown>
}

export interface Meta {
  current_page: number
  last_page: number
  total: number
  per_page: number
  from?: number
  to?: number
}

export interface Paginated<T> {
  data: T[]
  meta?: Meta
  current_page?: number
  last_page?: number
  total?: number
  per_page?: number
}

export interface AiReply {
  session_token: string
  conversation_id: number
  intent: string
  mode: string
  message: string
  data?: unknown
  suggestions: string[]
  disclaimer: string
}

export interface ApiConfig {
  brand: {
    name: string
    legal_name: string
    tagline: string
    logo_url: string
    support_email: string
    support_phone: string
    address: string
  }
  currency: string
  currency_symbol: string
  regulatory: {
    status: string
    live_lending_enabled: boolean
    simulation_mode: boolean
    notice: string
  }
  limits: { min_principal: number; max_principal: number; min_months: number; max_months: number }
  default_pricing: Record<string, string | boolean>
  savings: { collection_enabled: boolean; planner_only: boolean }
  ai: { provider: string; mode: string }
}

export interface AdminDashboardData {
  cards: {
    total_customers: number
    new_customers: number
    pending_applications: number
    approved_applications: number
    rejected_applications: number
    active_loans: number
    total_principal_disbursed: number
    total_outstanding: number
    total_repayments: number
    overdue_loans: number
    upcoming_repayments: number
    security_deposits_held: number
    collection_rate: number
    test_loans: number
  }
  trend: Array<{ month: string; applications: number; disbursed: number; repayments: number }>
  recent_applications: LoanApplication[]
  recent_loans: Loan[]
  recent_payments: Payment[]
  queues: { kyc_review: number; overdue: number; applications: number }
  environment: { simulation_mode: boolean; regulatory_status: string; note: string }
}

export interface CustomerDashboardData {
  customer: { reference: string; name: string; kyc_status: string; phone_verified: boolean; email_verified: boolean }
  active_loan: null | {
    reference: string
    status: string
    principal: string
    outstanding_balance: string
    total_repayment: string
    monthly_instalment: string
    next_due_date?: string
    next_due_amount?: string
    remaining_instalments: number
    total_paid: string
  }
  applications: { total: number; pending: number; latest_status?: string }
  security_deposit: null | { reference: string; status: string; amount_required: string; amount_held: string }
  savings: { goals: number; active_goals: number; target_total: string; planner_only: boolean }
  recent_activities: NotificationItem[]
}

export interface SystemSetting {
  id: number
  key: string
  value: string | null
  type: string
  group_name: string
  label: string
  description?: string
  is_public: boolean
  updated_at: string
}

export interface StaffUser {
  id: number
  name: string
  email: string
  phone?: string
  status: string
  staff_code?: string
  two_factor_enabled: boolean
  last_login_at?: string
  role?: Role
  branch?: { id: number; name: string; code: string }
}

export interface SandboxAccount {
  id: number
  reference: string
  account_number: string
  account_name: string
  currency: string
  ledger_balance: string
  available_balance: string
  status: string
  is_sandbox: boolean
  tier?: string
  per_transaction_limit?: string
  daily_out_limit?: string
  monthly_out_limit?: string
}

export interface SandboxTransaction {
  id: number
  reference: string
  type: string
  direction: 'credit' | 'debit'
  amount: string
  fee: string
  balance_after: string
  status: string
  counterparty_name?: string | null
  counterparty_account_number?: string | null
  narration?: string | null
  metadata?: Record<string, unknown> | null
  created_at?: string | null
}

export interface SandboxDashboard {
  mode: 'sandbox'
  label: string
  account: SandboxAccount
  month: { money_in: string; money_out: string }
  savings_funded: string
  recent: SandboxTransaction[]
  goals: Array<{ id: number; reference: string; name: string; target_amount: string; sandbox_balance: string }>
  loans: Array<{ id: number; reference: string; outstanding_balance: string; monthly_instalment: string; status: string }>
  beneficiaries: Array<{ id: number; name: string; account_number: string; bank_name: string }>
}

export interface BillPlan {
  code: string
  name: string
  amount: number | string
  validity?: string
  description?: string
}

export interface BillProvider {
  code: string
  name: string
  short: string
  color: string
  identifier: 'phone' | 'meter' | 'smartcard' | 'account'
  identifier_label: string
  amount_type: 'open' | 'plan'
  min?: number
  max?: number
  meter_types?: Array<'prepaid' | 'postpaid'>
  plans?: BillPlan[]
  token?: boolean
  category: string
  category_name: string
}

export interface BillCategory {
  key: string
  name: string
  icon: string
  description: string
  providers: BillProvider[]
}

export interface BillValidation {
  provider_code: string
  provider_name: string
  category: string
  category_name: string
  identifier: string
  identifier_label: string
  meter_type?: 'prepaid' | 'postpaid' | null
  account_name: string
  address?: string | null
  verified: boolean
  sandbox: boolean
}

export interface BillPayment {
  id: number
  reference: string
  provider_code: string
  provider_name: string
  provider_short?: string | null
  provider_color?: string | null
  category: string
  identifier: string
  identifier_label: string
  meter_type?: string | null
  plan_code?: string | null
  plan_name?: string | null
  amount: string
  fee: string
  status: string
  token?: string | null
  units?: string | null
  address?: string | null
  tariff?: string | null
  customer_name?: string | null
  narration?: string | null
  transaction_reference?: string | null
  paid_at?: string | null
  created_at?: string | null
}

export interface VirtualCard {
  id: number
  reference: string
  name_on_card: string
  brand: 'visa' | 'mastercard'
  brand_label: string
  design: 'emerald' | 'gold' | 'ink'
  last4: string
  masked_number: string
  expiry: string
  status: 'active' | 'frozen' | 'terminated'
  spend_limit: string
  currency: string
  created_at?: string | null
}

export interface VirtualCardDetails {
  id: number
  reference: string
  name_on_card: string
  number: string
  cvv: string
  expiry: string
  brand: 'visa' | 'mastercard'
  brand_label: string
  status: string
  spend_limit: string
  currency: string
  sandbox: boolean
}

export interface AjoMember {
  id: number
  name: string
  phone: string
  position: number
  is_creator: boolean
  status: string
}

export interface AjoScheduleCycle {
  cycle: number
  date: string
  recipient_member_id: number
  recipient_name: string
  amount: string
}

export interface AjoGroup {
  id: number
  reference: string
  name: string
  contribution_amount: string
  frequency: 'weekly' | 'monthly'
  member_limit: number
  start_date: string
  status: string
  rejection_reason?: string | null
  schedule: AjoScheduleCycle[]
  members: AjoMember[]
  created_at?: string
}

export interface DailySavingsAccount {
  id: number
  account_number: string
  account_name?: string | null
  balance: string
  daily_target: string
  monthly_deduction?: string
  cycle_days?: number
  start_date?: string | null
  next_settlement_date?: string | null
  status: string
}

export interface DailySavingsTransaction {
  id: number
  reference: string
  amount: string
  balance_after: string
  narration?: string | null
  agent?: string | null
  receipt_number?: string | null
  collection_date?: string | null
  remittance_id?: number | null
  created_at?: string | null
  customer?: string
  customer_reference?: string
}

export interface DailySavingsSummary {
  account: DailySavingsAccount
  today_total: string
  collected_total?: string
  successful_days?: number
  missed_days?: number
  expected_to_date?: string
  outstanding?: string
  expected_payout?: string
  history: DailySavingsTransaction[]
}

export interface VipInvestmentTerms {
  label: string
  currency: string
  monthly_rate: number
  monthly_rate_percent: number
  tenor_months: number
  min_amount: string
  max_amount: string
  requires_verified_kyc: boolean
  enabled: boolean
}

export interface VipInvestmentPayout {
  id: number
  reference: string
  kind: 'monthly' | 'principal'
  sequence: number
  amount: string
  status: string
  paid_at?: string | null
}

export interface VipInvestmentScheduleItem {
  sequence: number
  kind: 'monthly' | 'principal'
  due_at: string
  amount: string
  status: 'paid' | 'due' | 'upcoming'
  paid_at?: string | null
}

export interface VipInvestment {
  id: number
  reference: string
  principal: string
  monthly_rate_percent: number
  monthly_payout: string
  tenor_months: number
  total_return: string
  total_paid: string
  payouts_made: number
  status: string
  started_at: string
  maturity_at: string
  next_payout_at?: string | null
  principal_returned_at?: string | null
  schedule: VipInvestmentScheduleItem[]
  payouts: VipInvestmentPayout[]
  customer?: {
    id: number
    reference: string
    full_name: string
    phone?: string | null
    email?: string | null
  } | null
}

export interface VipInvestmentSummary {
  active_plans: number
  active_principal: string
  monthly_income: string
  total_earned: string
  completed_plans: number
  next_payout_at?: string | null
}

export interface VipInvestmentIndex {
  terms: VipInvestmentTerms
  summary: VipInvestmentSummary
  data: VipInvestment[]
}

export interface AlatPayCollection {
  id: number
  amount: string
  narration?: string | null
  channel?: string | null
  status: string
  paid_at?: string | null
  credited_at?: string | null
  reference?: string | null
  customer?: { reference: string; full_name: string } | null
}

export interface AlatPayWallet {
  id: number
  status: string
  account_number?: string | null
  account_name?: string | null
  bank_name: string
  bank_code: string
  wallet_type: number
  last_synced_at?: string | null
  last_error?: string | null
  total_collected: string
  collections: AlatPayCollection[]
  customer?: {
    id: number
    reference: string
    full_name: string
    phone?: string | null
    email?: string | null
  } | null
}

export interface AlatPayOverview {
  enabled: boolean
  configured: boolean
  mock: boolean
  bank_name: string
  bank_code: string
  wallet: AlatPayWallet | null
  summary: {
    total_collected: string
    collections: number
    last_collection_at?: string | null
  }
  setup: {
    kyc_status: string
    kyc_verified: boolean
    bvn_on_file: boolean
    bvn_last4?: string | null
    can_create: boolean
  }
}

export interface PayoutConfig {
  enabled: boolean
  provider: string
  environment: string
  verified: boolean
  mock: boolean
  currency: string
  min_amount: string
  max_amount: string
  fee: string
}

export interface PayoutEvent {
  event: string
  from_status?: string | null
  to_status?: string | null
  message?: string | null
  created_at?: string | null
}

export interface PayoutRequest {
  id: number
  reference: string
  type: string
  status: 'pending' | 'processing' | 'successful' | 'failed' | 'unknown' | 'reversed'
  amount: string
  fee: string
  bank_code: string
  bank_name: string
  account_number: string
  account_name: string
  narration?: string | null
  provider: string
  provider_reference?: string | null
  provider_status?: string | null
  provider_message?: string | null
  attempts: number
  created_at?: string | null
  submitted_at?: string | null
  completed_at?: string | null
  reversed_at?: string | null
  can_reconcile: boolean
  events: PayoutEvent[]
  customer?: {
    id: number
    reference: string
    full_name: string
    phone?: string | null
    email?: string | null
  } | null
  request_payload?: Record<string, unknown> | null
  response_payload?: Record<string, unknown> | null
}
