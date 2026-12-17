export type AuthInvalidationCode = 'unauthorized' | 'account_not_approved' | 'admin_forbidden' | 'account_changed'

export class NetworkError extends Error {
  readonly code = 'network_error'

  constructor(message = '网络连接失败，请检查网络后重试') {
    super(message)
    this.name = 'NetworkError'
  }
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }

  static fromResponse(status: number, value: unknown): ApiError {
    const record = isRecord(value)
    const nested = record && isRecord(value.error) ? value.error : undefined
    const code = nested && typeof nested.code === 'string' && nested.code.length > 0
      ? nested.code
      : 'request_failed'
    const message = nested && typeof nested.message === 'string' && nested.message.length > 0
      ? nested.message
      : '请求失败，请稍后重试'
    return new ApiError(status, code, message)
  }
}

export interface ApiTransport {
  request<T>(path: string, init?: RequestInit): Promise<T>
  onAuthInvalidated(listener: (code: AuthInvalidationCode) => void): () => void
}

type Fetcher = typeof fetch
type AuthInvalidationListener = (code: AuthInvalidationCode) => void

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const isSafeApiPath = (path: string): boolean => {
  if (!path.startsWith('/api')) return false
  if (path.startsWith('//')) return false
  try {
    const parsed = new URL(path, 'http://sql-buddy.invalid')
    return parsed.origin === 'http://sql-buddy.invalid' && parsed.pathname.startsWith('/api')
  } catch {
    return false
  }
}

const invalidPath = (path: string): ApiError => (
  new ApiError(0, 'invalid_path', `不安全的 API 地址: ${path}`)
)

const parseBody = async (response: Response): Promise<unknown> => {
  if (response.status === 204) return null

  try {
    // Reading text first lets us turn an empty or HTML error page into a stable
    // ApiError rather than leaking a SyntaxError from Response.json().
    const text = await response.text()
    if (text.trim() === '') return undefined
    try {
      return JSON.parse(text) as unknown
    } catch {
      return undefined
    }
  } catch (caught) {
    if (caught instanceof NetworkError || isFetchConnectivityError(caught)) {
      throw caught instanceof NetworkError ? caught : new NetworkError()
    }
    // A test double (or an older Response implementation) may only provide
    // json(). Keep that fallback defensive as well.
    try {
      return await response.json()
    } catch (fallbackError) {
      if (fallbackError instanceof NetworkError || isFetchConnectivityError(fallbackError)) {
        throw fallbackError instanceof NetworkError ? fallbackError : new NetworkError()
      }
      return undefined
    }
  }
}

const invalidResponse = (status: number): ApiError => (
  new ApiError(status, 'invalid_response', '服务器返回的数据无效')
)

const invalidationFor = (path: string, status: number, error: ApiError): AuthInvalidationCode | null => {
  if (status === 403 && error.code === 'admin_forbidden') return 'admin_forbidden'
  if (status === 403 && error.code === 'account_changed') return 'account_changed'
  if (error.code === 'account_not_approved') return 'account_not_approved'
  if (error.code === 'unauthenticated' || error.code === 'unauthorized') return 'unauthorized'
  // Some auth-session implementations use an empty 401 instead of an error
  // envelope. Login's invalid_credentials response must never be treated as
  // an expired browser session.
  if (status === 401 && /^\/api\/(?!auth\/(?:login|register)(?:[/?#]|$))/.test(path)) return 'unauthorized'
  return null
}

const isFetchConnectivityError = (error: unknown): boolean => {
  if (error instanceof TypeError) {
    return /failed to fetch|fetch failed|load failed|networkerror when attempting to fetch resource|network request failed/i.test(error.message)
  }
  return typeof DOMException !== 'undefined'
    && error instanceof DOMException
    && error.name === 'NetworkError'
}

const REQUEST_TIMEOUT_MS = 15_000

const createAbortError = (): Error => {
  if (typeof DOMException !== 'undefined') return new DOMException('请求已取消', 'AbortError')
  const error = new Error('请求已取消')
  error.name = 'AbortError'
  return error
}

const withRequestDeadline = async <T>(
  operation: (signal: AbortSignal) => Promise<T>,
  callerSignal?: AbortSignal | null,
): Promise<T> => {
  const controller = new AbortController()
  let timeout: ReturnType<typeof setTimeout> | undefined
  let timedOut = false
  let callerAborted = false
  let callerAbortReason: unknown
  let rejectCallerAbort: ((reason?: unknown) => void) | undefined
  let removeCallerAbortListener: (() => void) | undefined

  const callerAbortPromise = callerSignal == null
    ? undefined
    : new Promise<never>((_, reject) => { rejectCallerAbort = reject })
  const handleCallerAbort = (): void => {
    callerAborted = true
    callerAbortReason = callerSignal?.reason ?? createAbortError()
    controller.abort(callerAbortReason)
    rejectCallerAbort?.(callerAbortReason)
  }

  try {
    if (callerSignal != null) {
      if (callerSignal.aborted) {
        handleCallerAbort()
      } else {
        callerSignal.addEventListener('abort', handleCallerAbort)
        removeCallerAbortListener = () => callerSignal.removeEventListener('abort', handleCallerAbort)
      }
    }

    const deadlinePromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        timedOut = true
        controller.abort()
        reject(new NetworkError())
      }, REQUEST_TIMEOUT_MS)
    })
    const operationPromise = operation(controller.signal)
    const pending: Array<Promise<T> | Promise<never>> = [operationPromise, deadlinePromise]
    if (callerAbortPromise !== undefined) pending.push(callerAbortPromise)
    return await Promise.race(pending)
  } catch (caught) {
    if (timedOut) throw new NetworkError()
    if (callerAborted) throw callerAbortReason
    throw caught
  } finally {
    if (timeout !== undefined) clearTimeout(timeout)
    removeCallerAbortListener?.()
  }
}

export const createApiTransport = (fetcher?: Fetcher): ApiTransport => {
  const listeners = new Set<AuthInvalidationListener>()
  const requestFetch: Fetcher = fetcher ?? ((input, init) => {
    if (typeof globalThis.fetch !== 'function') return Promise.reject(new NetworkError('当前环境不支持网络请求'))
    return globalThis.fetch(input, init)
  })

  const notify = (code: AuthInvalidationCode) => {
    // Snapshotting means a listener may unsubscribe while notifications are in
    // flight without changing this dispatch, and exceptions remain isolated.
    for (const listener of Array.from(listeners)) {
      try { listener(code) } catch { /* listener errors cannot affect requests */ }
    }
  }

  return {
    async request<T>(path: string, init: RequestInit = {}) {
      if (!isSafeApiPath(path)) throw invalidPath(path)
      const { response, body } = await withRequestDeadline<{ response: Response; body: unknown }>(async (signal) => {
        let response: Response
        try {
          response = await requestFetch(path, {
            ...init,
            credentials: 'same-origin',
            cache: 'no-store',
            signal,
          })
        } catch (caught) {
          if (caught instanceof NetworkError) throw caught
          if (isFetchConnectivityError(caught)) throw new NetworkError()
          throw caught
        }
        return { response, body: await parseBody(response) }
      }, init.signal)
      if (!response.ok) {
        const error = body === undefined || body === null
          ? ApiError.fromResponse(response.status, undefined)
          : ApiError.fromResponse(response.status, body)
        const invalidation = invalidationFor(path, response.status, error)
        if (invalidation !== null) notify(invalidation)
        throw error
      }
      if (body === undefined) throw invalidResponse(response.status)
      return body as T
    },
    onAuthInvalidated(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

let sharedTransport: ApiTransport | null = null

export const getApiTransport = (): ApiTransport => {
  if (sharedTransport === null) sharedTransport = createApiTransport()
  return sharedTransport
}

// Keep a named production instance for consumers that prefer a value import,
// while getApiTransport remains available for lazy/SSR-safe consumers.
export const apiTransport = getApiTransport()
export const sharedApiTransport = apiTransport
