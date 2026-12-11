import { Navigate, Route, Routes } from 'react-router-dom'
import { BrandIntro } from '../components/BrandIntro'
import { LogoBurst } from '../components/LogoBurst'
import { NativeExperience } from '../components/native/NativeExperience'
import { NavigationLoading } from '../components/loading/NavigationLoading'
import { useAuth } from '../context/AuthContext'
import { PortalLayout } from '../layouts/PortalLayout'
import { RequireAuth } from '../components/Guards'
import { PageLoader } from '../components/UI'
import { ForgotPasswordPage, LoginPage, RegisterPage } from '../pages/auth/AuthPages'
import { PortalDashboard } from '../pages/portal/Dashboard'
import { ActivityPage } from '../pages/portal/Activity'
import { MoneyPage } from '../pages/portal/Money'
import { ApplicationsPage, ApplicationDetailPage, NewApplicationPage } from '../pages/portal/Applications'
import { LoanDetailPage, LoansPage } from '../pages/portal/Loans'
import { RepaymentsPage } from '../pages/portal/Repayments'
import { KycPage } from '../pages/portal/Kyc'
import { ProfilePage } from '../pages/portal/Profile'
import { SavingsDetailPage, SavingsPage } from '../pages/portal/Savings'
import { NotificationsPage } from '../pages/portal/Notifications'
import { PortalSupportPage } from '../pages/portal/Support'
import { BillsPage } from '../pages/portal/Bills'
import { CardsPage } from '../pages/portal/Cards'
import { AjoPage } from '../pages/portal/Ajo'
import { DailySavingsPage } from '../pages/portal/DailySavings'
import { InvestmentDetailPage, InvestmentsPage } from '../pages/portal/Investments'
import { FundWalletPage } from '../pages/portal/FundWallet'
import { PayoutsPage } from '../pages/portal/Payouts'

function AppEntry() {
  const { user, loading } = useAuth()
  if (loading) return <div className="app-stage"><div className="app-shell"><PageLoader label="Opening Budget Save" /></div></div>
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to="/portal" replace />
}

export function CustomerApp() {
  return (
    <>
      <BrandIntro />
      <LogoBurst />
      <NavigationLoading />
      <NativeExperience />
      <Routes>
        <Route path="/" element={<AppEntry />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/portal" element={<RequireAuth customer><PortalLayout /></RequireAuth>}>
          <Route index element={<PortalDashboard />} />
          <Route path="money" element={<MoneyPage />} />
          <Route path="fund" element={<FundWalletPage />} />
          <Route path="payouts" element={<PayoutsPage />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="bills" element={<BillsPage />} />
          <Route path="cards" element={<CardsPage />} />
          <Route path="ajo" element={<AjoPage />} />
          <Route path="daily-savings" element={<DailySavingsPage />} />
          <Route path="applications" element={<ApplicationsPage />} />
          <Route path="applications/new" element={<NewApplicationPage />} />
          <Route path="applications/:id" element={<ApplicationDetailPage />} />
          <Route path="loans" element={<LoansPage />} />
          <Route path="loans/:id" element={<LoanDetailPage />} />
          <Route path="repayments" element={<RepaymentsPage />} />
          <Route path="invest" element={<InvestmentsPage />} />
          <Route path="invest/:id" element={<InvestmentDetailPage />} />
          <Route path="savings" element={<SavingsPage />} />
          <Route path="savings/:id" element={<SavingsDetailPage />} />
          <Route path="kyc" element={<KycPage />} />
          <Route path="support" element={<PortalSupportPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
