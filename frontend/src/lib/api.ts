import axios from 'axios'

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  withXSRFToken: true,
  headers: {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
})

export async function ensureCsrf() {
  await axios.get('/sanctum/csrf-cookie', { withCredentials: true })
}

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 419) {
    const config = error.config as (typeof error.config & { _csrfRetry?: boolean }) | undefined
    if (config && !config._csrfRetry) {
      config._csrfRetry = true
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
