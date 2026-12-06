import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import { AuthProvider } from './context/AuthContext'
import { PublicLayout } from './layouts/PublicLayout'
import { PortalLayout } from './layouts/PortalLayout'
import { AdminLayout } from './layouts/AdminLayout'
import { RequireAuth } from './components/Guards'
import { HomePage } from './pages/public/HomePage'
import {
  AboutPage, CalculatorPage, ComplaintsPage, ContactPage, EligibilityPage, FaqPage,
  HowItWorksPage, LegalPage, LoanProductPage, SavingsPage, SupportPage,
} from './pages/public/PublicPages'
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/auth/AuthPages'
import { PortalDashboard } from './pages/portal/Dashboard'
import { ApplicationsPage, ApplicationDetailPage, NewApplicationPage } from './pages/portal/Applications'
import { LoanDetailPage, LoansPage } from './pages/portal/Loans'
import { RepaymentsPage } from './pages/portal/Repayments'
import { KycPage } from './pages/portal/Kyc'
import { ProfilePage } from './pages/portal/Profile'
import { SavingsDetailPage, SavingsPage as PortalSavingsPage } from './pages/portal/Savings'
import { NotificationsPage } from './pages/portal/Notifications'
import { PortalSupportPage } from './pages/portal/Support'
import { PendingPage } from './pages/PendingPage'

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
  return <RequireAuth admin><AdminLayout /></RequireAuth>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/loans/personal" element={<LoanProductPage category="personal" />} />
                <Route path="/loans/business" element={<LoanProductPage category="business" />} />
                <Route path="/calculator" element={<CalculatorPage />} />
                <Route path="/savings-goals" element={<SavingsPage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/eligibility" element={<EligibilityPage />} />
                <Route path="/faq" element={<FaqPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/support" element={<SupportPage />} />
                <Route path="/complaints" element={<ComplaintsPage />} />
                <Route path="/privacy" element={<LegalPage type="privacy" />} />
                <Route path="/terms" element={<LegalPage type="terms" />} />
              </Route>

              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              <Route path="/portal" element={<RequireAuth customer><PortalLayout /></RequireAuth>}>
                <Route index element={<PortalDashboard />} />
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
                <Route index element={<PendingPage />} />
                <Route path="assistant" element={<PendingPage />} />
                <Route path="applications" element={<PendingPage />} />
                <Route path="applications/:id" element={<PendingPage />} />
                <Route path="kyc" element={<PendingPage />} />
                <Route path="kyc/:id" element={<PendingPage />} />
                <Route path="loans" element={<PendingPage />} />
                <Route path="loans/:id" element={<PendingPage />} />
                <Route path="products" element={<PendingPage />} />
                <Route path="calculator" element={<PendingPage />} />
                <Route path="customers" element={<PendingPage />} />
                <Route path="customers/:id" element={<PendingPage />} />
                <Route path="payments" element={<PendingPage />} />
                <Route path="collections" element={<PendingPage />} />
                <Route path="overdue" element={<PendingPage />} />
                <Route path="guarantors" element={<PendingPage />} />
                <Route path="deposits" element={<PendingPage />} />
                <Route path="insurance" element={<PendingPage />} />
                <Route path="reports" element={<PendingPage />} />
                <Route path="communications" element={<PendingPage />} />
                <Route path="support" element={<PortalSupportPage />} />
                <Route path="staff" element={<PendingPage />} />
                <Route path="permissions" element={<PendingPage />} />
                <Route path="audit" element={<PendingPage />} />
                <Route path="settings" element={<PendingPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
