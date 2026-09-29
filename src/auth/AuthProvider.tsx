import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ApiError, getApiTransport, type ApiTransport } from '../api/client'
import { createAuthApi, type AuthApi, type LoginInput, type RegisterInput } from './api'
import {
  ACCOUNT_CACHE_KEY,
  isAccountUser,
  isIsoExpiry,
  isPublicSessionEnvelope,
  isSessionEnvelope,
  type AccountUser,
  type AuthState,
  type PublicSessionEnvelope,
} from './types'

export interface AuthActions {
  register(input: RegisterInput): Promise<AccountUser>
  login(input: LoginInput): Promise<AccountUser>
  logout(): Promise<void>
  resubmit(reason: string): Promise<AccountUser>
  refresh(): Promise<void>
}

export interface AuthContextValue {
  readonly state: AuthState
  readonly actions: AuthActions
  readonly pending: boolean
  readonly error: string | null
}

export interface AuthStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface AuthProviderProps {
  readonly children: ReactNode
  readonly client?: AuthApi
  readonly transport?: ApiTransport
  readonly onSessionCleared?: (userId: string) => void | Promise<void>
  readonly now?: () => Date
  /** Primarily useful for deterministic tests; defaults to window.localStorage. */
  readonly storage?: AuthStorageLike
}

const AuthContext = createContext<AuthContextValue | null>(null)
const defaultNow = (): Date => new Date()
const OFFLINE_MESSAGE = '当前无法连接服务器，请检查网络后重试'
const UNAVAILABLE_MESSAGE = '账号状态暂时无法确认，请检查网络后重试'
const MAX_TIMER_DELAY = 2_147_483_647

const defaultStorage = (): AuthStorageLike | undefined => {
  if (typeof window === 'undefined') return undefined
  try { return window.localStorage } catch { return undefined }
}

const errorMessage = (error: unknown): string => {
  if (error instanceof ApiError && error.message.trim() !== '') return error.message
  return UNAVAILABLE_MESSAGE
}

const isNetworkFailure = (error: unknown): boolean => {
  if (error instanceof ApiError) return false
  if (error instanceof TypeError) return true
  if (!(error instanceof Error)) return false
  if (error.name === 'TypeError' || error.name === 'NetworkError') return true
  return /failed to fetch|network request failed/i.test(error.message)
}

const expiryMillis = (value: string): number => Date.parse(value)

const isFutureExpiry = (value: string, now: () => Date): boolean => {
  const expires = expiryMillis(value)
  const current = now().getTime()
  return Number.isFinite(expires) && Number.isFinite(current) && expires > current
}

const invalidResponse = (): ApiError => new ApiError(200, 'invalid_response', '服务器返回的数据无效')

const parseCache = (raw: string | null): PublicSessionEnvelope | null => {
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isPublicSessionEnvelope(parsed) ? parsed : null
  } catch {
    return null
  }
}

const readSessionResult = (value: unknown): { readonly user: AccountUser; readonly expiresAt: string } => {
  if (!isSessionEnvelope(value) || value.user === null || value.expiresAt === null) throw invalidResponse()
  if (!isAccountUser(value.user) || !isIsoExpiry(value.expiresAt)) throw invalidResponse()
  return { user: value.user, expiresAt: value.expiresAt }
}

const readResubmittedUser = (value: unknown): AccountUser => {
  if (!isAccountUser(value)) throw invalidResponse()
  return value
}

interface ProviderResources {
  readonly client: AuthApi
  readonly transport: ApiTransport | null
  readonly storage: AuthStorageLike | undefined
}

export const AuthProvider = ({
  children,
  client,
  transport,
  onSessionCleared,
  now = defaultNow,
  storage,
}: AuthProviderProps) => {
  const nowRef = useRef(now)
  nowRef.current = now
  const callbackRef = useRef(onSessionCleared)
  callbackRef.current = onSessionCleared

  const resourcesRef = useRef<ProviderResources | null>(null)
  if (resourcesRef.current === null) {
    const providedTransport = transport ?? getApiTransport()
    resourcesRef.current = {
      client: client ?? createAuthApi(providedTransport),
      transport: providedTransport,
      storage: storage ?? defaultStorage(),
    }
  }
  const resources = resourcesRef.current
  const clientRef = useRef(resources.client)
  clientRef.current = resources.client

  const [state, setState] = useState<AuthState>({ kind: 'loading' })
  const [pendingCount, setPendingCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const mountedRef = useRef(false)
  const stateRef = useRef<AuthState>({ kind: 'loading' })
  const currentUserRef = useRef<AccountUser | null>(null)
  const sessionKeyRef = useRef<string | null>(null)
  const sessionSequenceRef = useRef(0)
  const notifiedSessionsRef = useRef(new Set<string>())
  const mutationGenerationRef = useRef(0)
  const operationChainRef = useRef<Promise<unknown>>(Promise.resolve())
  const mutationChainRef = useRef<Promise<unknown>>(Promise.resolve())
  const refreshPromiseRef = useRef<Promise<void> | null>(null)
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve())

  const publish = useCallback((next: AuthState) => {
    stateRef.current = next
    if (next.kind === 'authenticated') {
      currentUserRef.current = next.user
    } else {
      currentUserRef.current = null
    }
    if (mountedRef.current) setState(next)
  }, [])

  const beginPending = useCallback(() => {
    if (mountedRef.current) setPendingCount((count) => count + 1)
  }, [])
  const endPending = useCallback(() => {
    if (mountedRef.current) setPendingCount((count) => Math.max(0, count - 1))
  }, [])

  const clearCache = useCallback(() => {
    try { resources.storage?.removeItem(ACCOUNT_CACHE_KEY) } catch { /* storage is optional */ }
  }, [resources.storage])

  const writeCache = useCallback((user: AccountUser, expiresAt: string) => {
    const value = JSON.stringify({ user, expiresAt })
    try { resources.storage?.setItem(ACCOUNT_CACHE_KEY, value) } catch { /* continue in memory */ }
  }, [resources.storage])

  const readCache = useCallback((): PublicSessionEnvelope | null => {
    let raw: string | null
    try { raw = resources.storage?.getItem(ACCOUNT_CACHE_KEY) ?? null } catch { return null }
    const parsed = parseCache(raw)
    if (parsed === null || !isFutureExpiry(parsed.expiresAt, nowRef.current)) {
      if (raw !== null) clearCache()
      return null
    }
    return parsed
  }, [clearCache, resources.storage])

  const notifyCleared = useCallback((sessionKey: string | null, userId: string | null) => {
    if (sessionKey === null || userId === null || notifiedSessionsRef.current.has(sessionKey)) return
    notifiedSessionsRef.current.add(sessionKey)
    try {
      const result = callbackRef.current?.(userId)
      if (result !== undefined && typeof (result as Promise<void>).then === 'function') {
        void (result as Promise<void>).catch(() => undefined)
      }
    } catch { /* callback errors cannot prevent auth cleanup */ }
  }, [])

  const clearCurrent = useCallback((notify = true) => {
    const previousKey = sessionKeyRef.current
    const previousId = currentUserRef.current?.id ?? null
    sessionKeyRef.current = null
    currentUserRef.current = null
    clearCache()
    mutationGenerationRef.current += 1
    publish({ kind: 'signed-out' })
    if (notify) notifyCleared(previousKey, previousId)
  }, [clearCache, notifyCleared, publish])

  const publishSession = useCallback((
    user: AccountUser,
    expiresAt: string,
    offline: boolean,
    preserveSessionKey = false,
  ) => {
    if (!isAccountUser(user) || !isIsoExpiry(expiresAt)) throw invalidResponse()
    if (!isFutureExpiry(expiresAt, nowRef.current)) {
      clearCurrent(true)
      throw new ApiError(401, 'session_expired', '登录已过期，请重新登录')
    }
    if (!preserveSessionKey || sessionKeyRef.current === null || currentUserRef.current?.id !== user.id) {
      sessionSequenceRef.current += 1
      sessionKeyRef.current = `${user.id}:${sessionSequenceRef.current}`
    }
    currentUserRef.current = user
    writeCache(user, expiresAt)
    publish({ kind: 'authenticated', user, expiresAt, offline })
  }, [clearCurrent, publish, writeCache])

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const previous = operationChainRef.current
    const next = previous.then(task, task)
    operationChainRef.current = next.then(() => undefined, () => undefined)
    return next
  }, [])

  const enqueueMutation = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const previous = mutationChainRef.current
    const next = previous.then(task, task)
    mutationChainRef.current = next.then(() => undefined, () => undefined)
    return next
  }, [])

  const runMutation = useCallback(<T,>(task: (generation: number) => Promise<T>): Promise<T> => {
    const generation = ++mutationGenerationRef.current
    if (mountedRef.current) setError(null)
    return enqueueMutation(async () => {
      beginPending()
      try {
        return await task(generation)
      } catch (caught) {
        if (mountedRef.current && generation === mutationGenerationRef.current) setError(errorMessage(caught))
        throw caught
      } finally {
        endPending()
      }
    })
  }, [beginPending, endPending, enqueueMutation])

  const refresh = useCallback((): Promise<void> => {
    if (refreshPromiseRef.current !== null) return refreshPromiseRef.current
    const generation = mutationGenerationRef.current
    if (mountedRef.current) setError(null)
    const promise = enqueue(async () => {
      beginPending()
      try {
        const result = await clientRef.current.session()
        if (generation !== mutationGenerationRef.current || !mountedRef.current) return
        if (!isSessionEnvelope(result)) throw invalidResponse()
        if (result.user === null || result.expiresAt === null) {
          clearCurrent(true)
          return
        }
        const session = readSessionResult(result)
        publishSession(session.user, session.expiresAt, false, true)
      } catch (caught) {
        if (generation !== mutationGenerationRef.current || !mountedRef.current) return
        if (isNetworkFailure(caught) && stateRef.current.kind === 'authenticated') {
          const cached = readCache()
          if (cached !== null) {
            publishSession(cached.user, cached.expiresAt, true, true)
            return
          }
        }
        if (mountedRef.current) setError(errorMessage(caught))
        throw caught
      } finally {
        endPending()
      }
    })
    const tracked = promise.finally(() => {
      if (refreshPromiseRef.current === tracked) refreshPromiseRef.current = null
    })
    refreshPromiseRef.current = tracked
    return tracked
  }, [beginPending, clearCurrent, endPending, enqueue, publishSession, readCache])
  refreshRef.current = refresh

  const bootstrap = useCallback(() => {
    const generation = mutationGenerationRef.current
    return enqueue(async () => {
      beginPending()
      const cachedAtStart = readCache()
      try {
        const result = await clientRef.current.session()
        if (generation !== mutationGenerationRef.current || !mountedRef.current) return
        if (!isSessionEnvelope(result)) throw invalidResponse()
        if (result.user === null || result.expiresAt === null) {
          clearCurrent(true)
          return
        }
        const session = readSessionResult(result)
        publishSession(session.user, session.expiresAt, false)
      } catch (caught) {
        if (generation !== mutationGenerationRef.current || !mountedRef.current) return
        if (isNetworkFailure(caught)) {
          const cached = cachedAtStart ?? readCache()
          if (cached !== null && isFutureExpiry(cached.expiresAt, nowRef.current)) {
            publishSession(cached.user, cached.expiresAt, true)
            return
          }
        }
        if (isNetworkFailure(caught)) publish({ kind: 'unavailable', message: OFFLINE_MESSAGE })
        else publish({ kind: 'unavailable', message: errorMessage(caught) })
        if (mountedRef.current) setError(errorMessage(caught))
      } finally {
        endPending()
      }
    })
  }, [beginPending, clearCurrent, endPending, enqueue, publish, publishSession, readCache])

  const register = useCallback((input: RegisterInput) => runMutation(async (generation) => {
    const result = await clientRef.current.register(input)
    const session = readSessionResult(result)
    if (generation !== mutationGenerationRef.current || !mountedRef.current) return session.user
    publishSession(session.user, session.expiresAt, false)
    mutationGenerationRef.current += 1
    return session.user
  }), [publishSession, runMutation])

  const login = useCallback((input: LoginInput) => runMutation(async (generation) => {
    const result = await clientRef.current.login(input)
    const session = readSessionResult(result)
    if (generation !== mutationGenerationRef.current || !mountedRef.current) return session.user
    publishSession(session.user, session.expiresAt, false)
    mutationGenerationRef.current += 1
    return session.user
  }), [publishSession, runMutation])

  const logout = useCallback(() => {
    const previousKey = sessionKeyRef.current
    const previousId = currentUserRef.current?.id ?? null
    return runMutation(async (generation) => {
      try {
        await clientRef.current.logout()
      } finally {
        // A refresh can start after logout is invoked but before its request
        // settles. Invalidate only this logout's generation; a newer queued
        // mutation must remain authoritative and run normally afterward.
        if (mutationGenerationRef.current === generation) mutationGenerationRef.current += 1
        sessionKeyRef.current = null
        currentUserRef.current = null
        clearCache()
        publish({ kind: 'signed-out' })
        notifyCleared(previousKey, previousId)
      }
    })
  }, [clearCache, notifyCleared, publish, runMutation])

  const resubmit = useCallback((reason: string) => runMutation(async (generation) => {
    const current = stateRef.current
    if (current.kind !== 'authenticated') throw new ApiError(401, 'unauthorized', '请先登录')
    const user = readResubmittedUser(await clientRef.current.resubmit(reason))
    if (generation !== mutationGenerationRef.current || !mountedRef.current) return user
    if (!isFutureExpiry(current.expiresAt, nowRef.current)) {
      clearCurrent(true)
      throw new ApiError(401, 'session_expired', '登录已过期，请重新登录')
    }
    publish({ ...current, user })
    writeCache(user, current.expiresAt)
    mutationGenerationRef.current += 1
    return user
  }), [clearCurrent, publish, runMutation, writeCache])

  const actions = useMemo<AuthActions>(() => ({ register, login, logout, resubmit, refresh }), [login, logout, refresh, register, resubmit])

  useEffect(() => {
    mountedRef.current = true
    let cancelled = false
    if (!cancelled) void bootstrap()
    return () => {
      cancelled = true
      mountedRef.current = false
    }
  }, [bootstrap])

  useEffect(() => {
    const subscribedTransport = resources.transport
    if (subscribedTransport === null) return undefined
    const unsubscribe = subscribedTransport.onAuthInvalidated((code) => {
      if (code === 'unauthorized') {
        clearCurrent(true)
      } else if (currentUserRef.current !== null) {
        void refreshRef.current().catch(() => undefined)
      }
    })
    return unsubscribe
  }, [clearCurrent, resources.transport])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onOnline = () => { void refreshRef.current().catch(() => undefined) }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [])

  useEffect(() => {
    if (state.kind !== 'authenticated') return undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    const schedule = () => {
      if (cancelled) return
      const remaining = expiryMillis(state.expiresAt) - nowRef.current().getTime()
      if (!Number.isFinite(remaining) || remaining <= 0) {
        clearCurrent(true)
        return
      }
      const delay = Math.min(remaining, MAX_TIMER_DELAY)
      timer = setTimeout(() => {
        if (remaining > MAX_TIMER_DELAY) schedule()
        else clearCurrent(true)
      }, delay)
    }
    schedule()
    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [clearCurrent, state.kind, state.kind === 'authenticated' ? state.expiresAt : null])

  const value = useMemo<AuthContextValue>(() => ({
    state,
    actions,
    pending: pendingCount > 0,
    error,
  }), [actions, error, pendingCount, state])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthContextValue => {
  const value = useContext(AuthContext)
  if (value === null) throw new Error('useAuth must be used within an AuthProvider')
  return value
}
