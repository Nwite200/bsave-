import { Navigate, Route, Routes } from 'react-router-dom'
import { PublicLayout } from '../layouts/PublicLayout'
import { HomePage } from '../pages/public/HomePage'
import { BankingServicesPage } from '../pages/public/Banking'
import {
  AboutPage, CalculatorPage, ComplaintsPage, ContactPage, EligibilityPage, FaqPage,
  HowItWorksPage, LegalPage, LoanProductPage, SavingsPage, SupportPage,
} from '../pages/public/PublicPages'
import { RegisterPage } from '../pages/auth/AuthPages'

export function WebsiteApp() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/banking" element={<BankingServicesPage />} />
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
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/privacy" element={<LegalPage type="privacy" />} />
        <Route path="/terms" element={<LegalPage type="terms" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
