import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { AdminLayout } from '../layouts/AdminLayout'
import { RequireAuth } from '../components/Guards'
import { PageLoader } from '../components/UI'
import { StaffLoginPage } from '../pages/auth/StaffLogin'
import { AdminDashboardPage } from '../pages/admin/AdminDashboard'
import { AdminBankingPage } from '../pages/admin/Banking'
import { AdminAlatPayPage } from '../pages/admin/AlatPay'
import { AdminPayoutsPage } from '../pages/admin/Payouts'
import { AdminInvestmentsPage } from '../pages/admin/Investments'
import { AdminApplicationDetailPage, AdminApplicationsPage } from '../pages/admin/Applications'
import { AdminKycDetailPage, AdminKycPage } from '../pages/admin/Kyc'
import { AdminCustomerDetailPage, AdminCustomersPage } from '../pages/admin/Customers'
import { AdminLoanDetailPage, AdminLoansPage } from '../pages/admin/Loans'
import { AdminCalculatorPage, AdminProductsPage } from '../pages/admin/Products'
import { AdminAuditPage, AdminCollectionsPage, AdminCommunicationsPage, AdminDepositsPage, AdminGuarantorsPage, AdminInsurancePage, AdminOverduePage, AdminPaymentsPage, AdminReportsPage, AdminSupportPage } from '../pages/admin/Operations'
import { AdminLeadsPage } from '../pages/admin/Leads'
import { AdminAssistantPage, AdminSettingsPage, AdminStaffPage } from '../pages/admin/StaffSettings'
import { AdminAjoPage } from '../pages/admin/Ajo'
import { AdminDailySavingsPage } from '../pages/admin/DailySavings'

function PortalEntry() {
  const { user, loading } = useAuth()
  if (loading) return <PageLoader label="Checking staff session" />
  if (!user?.is_admin) return <Navigate to="/staff/login" replace />
  return <Navigate to="/admin" replace />
}

export function PortalApp() {
  return (
    <Routes>
      <Route path="/" element={<PortalEntry />} />
      <Route path="/staff/login" element={<StaffLoginPage />} />
      <Route path="/admin" element={<RequireAuth admin loginPath="/staff/login"><AdminLayout /></RequireAuth>}>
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
        <Route path="alatpay" element={<AdminAlatPayPage />} />
        <Route path="payouts" element={<AdminPayoutsPage />} />
        <Route path="investments" element={<AdminInvestmentsPage />} />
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
  )
}
