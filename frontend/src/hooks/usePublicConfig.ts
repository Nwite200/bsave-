import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { ApiConfig } from '../types'

const fallback: ApiConfig = {
  brand: {
    name: 'Budget S Bank',
    legal_name: 'Budget Save International Limited',
    tagline: 'Plan boldly. Borrow responsibly. Grow steadily.',
    logo_url: '/brand/budget-save-mark.png',
    support_email: 'support@budgets.ng',
    support_phone: '+234 800 000 0000',
    address: 'Lagos, Nigeria',
  },
  currency: 'NGN',
  currency_symbol: '₦',
  regulatory: {
    status: 'unapproved',
    live_lending_enabled: false,
    simulation_mode: true,
    notice: 'Budget S Bank is a trading name of Budget Save International Limited, a financial technology company. Neither is a licensed bank or deposit-taking institution. Phase 1 operates in simulation mode.',
  },
  limits: { min_principal: 10000, max_principal: 50000000, min_months: 1, max_months: 60 },
  default_pricing: { monthly_interest_rate: '0.0600', insurance_rate: '0.0500', annual_charge_rate: '0.0500', security_deposit_rate: '0.1000' },
  savings: { collection_enabled: false, planner_only: true },
  ai: { provider: 'rules', mode: 'rules_only' },
}

export function usePublicConfig() {
  return useQuery({
    queryKey: ['public-config'],
    queryFn: async () => (await api.get('/public/config')).data as ApiConfig,
    staleTime: 5 * 60 * 1000,
    placeholderData: fallback,
  })
}

export { fallback as fallbackConfig }
