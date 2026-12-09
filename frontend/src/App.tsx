import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import { BrandIntro } from './components/BrandIntro'
import { LogoBurst } from './components/LogoBurst'
import { NativeExperience } from './components/native/NativeExperience'
import { BudgetSLoadingProvider } from './components/loading/LoadingProvider'
import { NavigationLoading } from './components/loading/NavigationLoading'
import { AuthProvider, useAuth } from './context/AuthContext'
import { PortalLayout } from './layouts/PortalLayout'
import { AdminLayout } from './layouts/AdminLayout'
import { RequireAuth } from './components/Guards'
import { PageLoader } from './components/UI'
import { ForgotPasswordPage, LoginPage, RegisterPage, StaffLoginPage } from './pages/auth/AuthPages'
import { PortalDashboard } from './pages/portal/Dashboard'
import { MoneyPage } from './pages/portal/Money'
import { ApplicationsPage, ApplicationDetailPage, NewApplicationPage } from './pages/portal/Applications'
import { LoanDetailPage, LoansPage } from './pages/portal/Loans'
import { RepaymentsPage } from './pages/portal/Repayments'
import { KycPage } from './pages/portal/Kyc'
import { ProfilePage } from './pages/portal/Profile'
import { SavingsDetailPage, SavingsPage as PortalSavingsPage } from './pages/portal/Savings'
import { NotificationsPage } from './pages/portal/Notifications'
import { PortalSupportPage } from './pages/portal/Support'
import { BillsPage } from './pages/portal/Bills'
import { AjoPage } from './pages/portal/Ajo'
import { DailySavingsPage } from './pages/portal/DailySavings'
import { CardsPage } from './pages/portal/Cards'
import { LegalPage } from './pages/public/PublicPages'
import { AdminDashboardPage } from './pages/admin/AdminDashboard'
import { AdminAjoPage } from './pages/admin/Ajo'
import { AdminDailySavingsPage } from './pages/admin/DailySavings'
import { AdminBankingPage } from './pages/admin/Banking'
import { AdminApplicationDetailPage, AdminApplicationsPage } from './pages/admin/Applications'
import { AdminKycDetailPage, AdminKycPage } from './pages/admin/Kyc'
import { AdminCustomerDetailPage, AdminCustomersPage } from './pages/admin/Customers'
import { AdminLoanDetailPage, AdminLoansPage } from './pages/admin/Loans'
import { AdminCalculatorPage, AdminProductsPage } from './pages/admin/Products'
import { AdminAuditPage, AdminCollectionsPage, AdminCommunicationsPage, AdminDepositsPage, AdminGuarantorsPage, AdminInsurancePage, AdminOverduePage, AdminPaymentsPage, AdminReportsPage, AdminSupportPage } from './pages/admin/Operations'
import { AdminLeadsPage } from './pages/admin/Leads'
import { AdminAssistantPage, AdminSettingsPage, AdminStaffPage } from './pages/admin/StaffSettings'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
})

function AdminOnly() {
  return <RequireAuth admin loginPath="/staff/login"><AdminLayout /></RequireAuth>
}

/** The app has no public marketing site. `/` opens the customer app. */
function AppEntry() {
  const { user, loading } = useAuth()
  if (loading) return <div className="app-stage"><div className="app-shell"><PageLoader label="Opening Budget S" /></div></div>
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={user.is_admin ? '/admin' : '/portal'} replace />
}

function LegalScreen({ type }: { type: 'privacy' | 'terms' }) {
  return (
    <div className="app-stage">
      <div className="app-shell">
        <div className="px-4 pb-16 pt-6">
          <a href="/login" className="mb-4 inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald">← Back to the app</a>
          <LegalPage type={type} />
        </div>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BudgetSLoadingProvider>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <BrandIntro />
            <LogoBurst />
            <NavigationLoading />
            <NativeExperience />
            <Routes>
              <Route path="/" element={<AppEntry />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/staff/login" element={<StaffLoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/privacy" element={<LegalScreen type="privacy" />} />
              <Route path="/terms" element={<LegalScreen type="terms" />} />

              <Route path="/portal" element={<RequireAuth customer><PortalLayout /></RequireAuth>}>
                <Route index element={<PortalDashboard />} />
                <Route path="money" element={<MoneyPage />} />
                <Route path="bills" element={<BillsPage />} />
                <Route path="ajo" element={<AjoPage />} />
                <Route path="daily-savings" element={<DailySavingsPage />} />
                <Route path="cards" element={<CardsPage />} />
                <Route path="applications" element={<ApplicationsPage />} />
                <Route path="applications/new" element={<NewApplicationPage />} />
                <Route path="applications/:id" element={<ApplicationDetailPage />} />
                <Route path="loans" element={<LoansPage />} />
                <Route path="loans/:id" element={<LoanDetailPage />} />
                <Route path="repayments" element={<RepaymentsPage />} />
                <Route path="savings" element={<PortalSavingsPage />} />
                <Route path="savings/:id" element={<SavingsDetailPage />} />
                <Route path="kyc" element={<KycPage />} />
                <Route path="support" element={<PortalSupportPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>

              <Route path="/admin" element={<AdminOnly />}>
                <Route index element={<AdminDashboardPage />} />
                <Route path="assistant" element={<AdminAssistantPage />} />
                <Route path="ajo" element={<AdminAjoPage />} />
                <Route path="daily-savings" element={<AdminDailySavingsPage />} />
                <Route path="applications" element={<AdminApplicationsPage />} />
                <Route path="applications/:id" element={<AdminApplicationDetailPage />} />
                <Route path="kyc" element={<AdminKycPage />} />
                <Route path="kyc/:id" element={<AdminKycDetailPage />} />
                <Route path="loans" element={<AdminLoansPage />} />
                <Route path="loans/:id" element={<AdminLoanDetailPage />} />
                <Route path="products" element={<AdminProductsPage />} />
                <Route path="calculator" element={<AdminCalculatorPage />} />
                <Route path="customers" element={<AdminCustomersPage />} />
                <Route path="leads" element={<AdminLeadsPage />} />
                <Route path="customers/:id" element={<AdminCustomerDetailPage />} />
                <Route path="payments" element={<AdminPaymentsPage />} />
                <Route path="collections" element={<AdminCollectionsPage />} />
                <Route path="overdue" element={<AdminOverduePage />} />
                <Route path="guarantors" element={<AdminGuarantorsPage />} />
                <Route path="deposits" element={<AdminDepositsPage />} />
                <Route path="insurance" element={<AdminInsurancePage />} />
                <Route path="banking" element={<AdminBankingPage />} />
                <Route path="reports" element={<AdminReportsPage />} />
                <Route path="communications" element={<AdminCommunicationsPage />} />
                <Route path="support" element={<AdminSupportPage />} />
                <Route path="staff" element={<AdminStaffPage />} />
                <Route path="permissions" element={<AdminStaffPage permissionsMode />} />
                <Route path="audit" element={<AdminAuditPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
      </BudgetSLoadingProvider>
    </QueryClientProvider>
  )
}
