const CUSTOMER_TOKEN_KEY = 'vimscare_customer_token'
const ADMIN_TOKEN_KEY = 'vimscare_superadmin_token'

export function getCustomerToken(): string | null {
  return localStorage.getItem(CUSTOMER_TOKEN_KEY)
}

export function setCustomerToken(token: string | null) {
  if (token) localStorage.setItem(CUSTOMER_TOKEN_KEY, token)
  else localStorage.removeItem(CUSTOMER_TOKEN_KEY)
}

export function getSuperAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY)
}

export function setSuperAdminToken(token: string | null) {
  if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token)
  else localStorage.removeItem(ADMIN_TOKEN_KEY)
}

interface RequestOptions {
  method?: string
  body?: unknown
  token?: string | null
  isFormData?: boolean
  timeoutMs?: number
  signal?: AbortSignal
}

export async function apiRequest<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, token, isFormData = false, timeoutMs = 8000, signal } = options
  const headers: Record<string, string> = {}

  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const controller = new AbortController()
  const onParentAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onParentAbort, { once: true })
  }

  const timeoutId =
    timeoutMs > 0
      ? window.setTimeout(() => {
          controller.abort()
        }, timeoutMs)
      : null

  try {
    const response = await fetch(url, {
      method,
      headers,
      signal: controller.signal,
      body: isFormData
        ? (body as FormData)
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
    })

    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(data?.error || `Request failed with status ${response.status}`)
    }
    return data as T
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (signal?.aborted) throw err
      throw new Error('Server took too long to respond. Please retry.')
    }
    throw err
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId)
    if (signal) signal.removeEventListener('abort', onParentAbort)
  }
}

export async function downloadAdminCsv(endpoint: string, filename: string) {
  const token = getSuperAdminToken()
  const response = await fetch(endpoint, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) {
    throw new Error('Unable to download CSV file.')
  }
  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)
}
