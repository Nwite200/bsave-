import axios from 'axios'
import { globalLoading, messageForRequest } from '../components/loading/loadingBus'

function normalizeApiBase(value?: string) {
  const trimmed = (value ?? '').trim().replace(/\/+$/, '')
  if (!trimmed) return '/api'
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`
}

export const apiBaseUrl = normalizeApiBase(import.meta.env.VITE_API_BASE_URL)
export const isCrossOriginApi = typeof window !== 'undefined'
  && new URL(apiBaseUrl, window.location.origin).origin !== window.location.origin
const stagingAuth = (import.meta.env.VITE_STAGING_AUTH ?? '').trim()
const stagingHeaders = stagingAuth ? { Authorization: `Basic ${stagingAuth}` } : {}

let csrfToken: string | null = null

export const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 20_000,
  withCredentials: true,
  // Same-origin web uses the XSRF cookie; bundled Android uses an explicit
  // session-bound CSRF token from the staging API.
  withXSRFToken: !isCrossOriginApi,
  headers: {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...stagingHeaders,
  },
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
})

export async function ensureCsrf() {
  if (isCrossOriginApi) {
    const response = await axios.get(`${apiBaseUrl}/csrf-token`, {
      withCredentials: true,
      timeout: 15_000,
      headers: stagingHeaders,
    })
    csrfToken = String(response.data.token ?? '')
    if (!csrfToken) throw new Error('The staging API did not return a CSRF token.')
    return
  }

  await axios.get('/sanctum/csrf-cookie', { withCredentials: true, timeout: 15_000, headers: stagingHeaders })
}

type LoadingConfig = { _budgetLoading?: boolean }
api.interceptors.request.use((config) => {
  if (isCrossOriginApi && csrfToken) config.headers.set('X-CSRF-TOKEN', csrfToken)
  const message = messageForRequest(config.method ?? 'get', config.url ?? '')
  if (message) {
    ;(config as typeof config & LoadingConfig)._budgetLoading = true
    const compact = (config.method ?? 'get').toLowerCase() === 'get' || (config.url ?? '').includes('/ai/')
    globalLoading.start(message, compact ? 'compact' : 'full')
  }
  return config
})

api.interceptors.response.use(
  (response) => {
    if ((response.config as typeof response.config & LoadingConfig)._budgetLoading) globalLoading.stop()
    return response
  },
  (error) => {
    if (axios.isAxiosError(error) && (error.config as typeof error.config & LoadingConfig)?._budgetLoading) globalLoading.stop()
    return Promise.reject(error)
  },
)

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 419) {
    const config = error.config as (typeof error.config & { _csrfRetry?: boolean }) | undefined
    if (config && !config._csrfRetry) {
      config._csrfRetry = true
      ;(config as typeof config & LoadingConfig)._budgetLoading = false
      await ensureCsrf()
      return api.request(config)
    }
  }
  return Promise.reject(error)
})

export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; errors?: Record<string, string[]> } | undefined
    if (data?.errors) {
      const first = Object.values(data.errors)[0]
      if (first?.[0]) return first[0]
    }
    if (data?.message) return data.message
    if (error.code === 'ERR_NETWORK') return 'The service is unreachable. Check that the API is running.'
  }
  return 'Something went wrong. Please try again.'
}

export async function downloadFile(url: string, filename: string) {
  const response = await api.get(url, { responseType: 'blob' })
  const blobUrl = URL.createObjectURL(response.data as Blob)
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(blobUrl)
}
