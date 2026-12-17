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
import { ApiError, getApiTransport, NetworkError, type ApiTransport } from '../api/client'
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
  clearError(): void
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

export class AuthOperationSupersededError extends Error {
  readonly code = 'operation_superseded'

  constructor() {
    super('账号操作已被更新的操作取代')
    this.name = 'AuthOperationSupersededError'
  }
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
  return error instanceof NetworkError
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
  const cacheGenerationRef = useRef(0)
  const refreshPromiseRef = useRef<Promise<void> | null>(null)
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve())
  const unauthorizedCheckRef = useRef<Promise<void> | null>(null)
  const logoutPendingRef = useRef(false)
  const cacheIdentityRef = useRef<string | null | undefined>(undefined)
  const externalRevalidationRef = useRef<Promise<void> | null>(null)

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
    cacheIdentityRef.current = null
  }, [resources.storage])

  const writeCache = useCallback((user: AccountUser, expiresAt: string) => {
    try {
      const publicUser: AccountUser = {
        id: user.id,
        username: user.username,
        role: user.role,
        status: user.status,
        applicationReason: user.applicationReason,
        rejectionReason: user.rejectionReason,
      }
      const value = JSON.stringify({ user: publicUser, expiresAt })
      resources.storage?.setItem(ACCOUNT_CACHE_KEY, value)
      cacheIdentityRef.current = user.id
    } catch { /* continue in memory */ }
  }, [resources.storage])

  const readCache = useCallback((): PublicSessionEnvelope | null => {
    let raw: string | null
    try { raw = resources.storage?.getItem(ACCOUNT_CACHE_KEY) ?? null } catch { return null }
    const parsed = parseCache(raw)
    cacheIdentityRef.current = parsed?.user.id ?? null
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
    const hadAuthenticatedSession = previousKey !== null
      || previousId !== null
      || stateRef.current.kind === 'authenticated'
    sessionKeyRef.current = null
    currentUserRef.current = null
    clearCache()
    mutationGenerationRef.current += 1
    if (notify) notifyCleared(previousKey, previousId)
    publish({ kind: 'signed-out' })
    if (hadAuthenticatedSession && mountedRef.current) setError(null)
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
    const previousKey = sessionKeyRef.current
    const previousId = currentUserRef.current?.id ?? null
    if (previousKey !== null && previousId !== null && previousId !== user.id) {
      // Switching identities must release progress owned by the prior
      // account before the new session becomes current. notifyCleared is
      // session-keyed, so a later clear cannot double-notify this account.
      notifyCleared(previousKey, previousId)
    }
    if (!preserveSessionKey || sessionKeyRef.current === null || currentUserRef.current?.id !== user.id) {
      sessionSequenceRef.current += 1
      sessionKeyRef.current = `${user.id}:${sessionSequenceRef.current}`
    }
    currentUserRef.current = user
    writeCache(user, expiresAt)
    publish({ kind: 'authenticated', user, expiresAt, offline })
  }, [clearCurrent, notifyCleared, publish, writeCache])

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
        if (generation !== mutationGenerationRef.current || !mountedRef.current) {
          throw new AuthOperationSupersededError()
        }
        if (mountedRef.current && generation === mutationGenerationRef.current && !(caught instanceof AuthOperationSupersededError)) {
          setError(errorMessage(caught))
        }
        throw caught
      } finally {
        endPending()
      }
    })
  }, [beginPending, endPending, enqueueMutation])

  const refresh = useCallback((): Promise<void> => {
    if (refreshPromiseRef.current !== null) return refreshPromiseRef.current
    const requestedGeneration = mutationGenerationRef.current
    const mutationBarrier = mutationChainRef.current
    if (mountedRef.current) setError(null)
    const promise = enqueue(async () => {
      // Mutations are the authoritative state writers. A refresh requested
      // while one is pending waits for it and then becomes a no-op if that
      // mutation advanced the epoch; this prevents transient resurrection
      // during logout and prevents stale profiles from winning a login.
      await mutationBarrier
      if (requestedGeneration !== mutationGenerationRef.current || !mountedRef.current) return
      const generation = mutationGenerationRef.current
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

  const revalidateUnauthorized = useCallback((): Promise<void> => {
    if (unauthorizedCheckRef.current !== null) return unauthorizedCheckRef.current
    const capturedKey = sessionKeyRef.current
    const capturedUserId = currentUserRef.current?.id ?? null
    if (capturedKey === null || capturedUserId === null) {
      // There is no authenticated identity to invalidate. In particular,
      // ignore stale 401s that arrive while a new login/register is pending;
      // clearing here would advance the mutation epoch and cancel it.
      return Promise.resolve()
    }
    const requestedGeneration = mutationGenerationRef.current
    const mutationBarrier = mutationChainRef.current
    const promise = enqueue(async () => {
      await mutationBarrier
      if (!mountedRef.current || requestedGeneration !== mutationGenerationRef.current
        || sessionKeyRef.current !== capturedKey || currentUserRef.current?.id !== capturedUserId) return
      beginPending()
      try {
        const result = await clientRef.current.session()
        if (!mountedRef.current || requestedGeneration !== mutationGenerationRef.current
          || sessionKeyRef.current !== capturedKey || currentUserRef.current?.id !== capturedUserId) return
        if (!isSessionEnvelope(result)) throw invalidResponse()
        if (result.user === null || result.expiresAt === null) {
          clearCurrent(true)
          return
        }
        const session = readSessionResult(result)
        if (session.user.id !== capturedUserId) {
          // The invalidation may belong to a request that started under an
          // older account. A revalidation for that response must not evict a
          // newer authenticated identity that is already in this provider.
          return
        }
        publishSession(session.user, session.expiresAt, false, true)
      } catch (caught) {
        if (!mountedRef.current || requestedGeneration !== mutationGenerationRef.current
          || sessionKeyRef.current !== capturedKey || currentUserRef.current?.id !== capturedUserId) return
        if (caught instanceof ApiError && (caught.status === 401 || caught.code === 'unauthorized' || caught.code === 'unauthenticated')) {
          clearCurrent(true)
        } else if (mountedRef.current && !(caught instanceof NetworkError)) {
          setError(errorMessage(caught))
        }
      } finally {
        endPending()
      }
    })
    const tracked = promise.finally(() => {
      if (unauthorizedCheckRef.current === tracked) unauthorizedCheckRef.current = null
    })
    unauthorizedCheckRef.current = tracked
    return tracked
  }, [beginPending, clearCurrent, endPending, enqueue, publishSession])

  const bootstrap = useCallback(() => {
    const generation = mutationGenerationRef.current
    const mutationBarrier = mutationChainRef.current
    const cacheGeneration = cacheGenerationRef.current
    return enqueue(async () => {
      await mutationBarrier
      if (generation !== mutationGenerationRef.current || !mountedRef.current) return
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
        publishSession(session.user, session.expiresAt, false)
      } catch (caught) {
        if (generation !== mutationGenerationRef.current || !mountedRef.current) return
        if (isNetworkFailure(caught)) {
          const cached = readCache()
          // A cross-tab storage event may have removed/replaced the snapshot
          // while this request was in flight. readCache() is deliberately
          // performed after the failure; never fall back to an old snapshot.
          if (cacheGeneration !== cacheGenerationRef.current && cached === null) {
            publish({ kind: 'unavailable', message: OFFLINE_MESSAGE })
            return
          }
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

  const revalidateExternalIdentity = useCallback((force = false): Promise<void> => {
    if (!force && externalRevalidationRef.current !== null) return externalRevalidationRef.current
    const previousKey = sessionKeyRef.current
    const previousId = currentUserRef.current?.id ?? null
    // The cleanup callback must run while the old identity is still captured;
    // App uses it to dispose the old progress coordinator synchronously.
    notifyCleared(previousKey, previousId)
    sessionKeyRef.current = null
    currentUserRef.current = null
    mutationGenerationRef.current += 1
    refreshPromiseRef.current = null
    unauthorizedCheckRef.current = null
    if (mountedRef.current) {
      setError(null)
      publish({ kind: 'loading' })
    }
    const pending = bootstrap().finally(() => {
      if (externalRevalidationRef.current === pending) externalRevalidationRef.current = null
    })
    externalRevalidationRef.current = pending
    return pending
  }, [bootstrap, notifyCleared, publish])

  const register = useCallback((input: RegisterInput) => runMutation(async (generation) => {
    const result = await clientRef.current.register(input)
    const session = readSessionResult(result)
    if (generation !== mutationGenerationRef.current || !mountedRef.current) throw new AuthOperationSupersededError()
    publishSession(session.user, session.expiresAt, false)
    mutationGenerationRef.current += 1
    return session.user
  }), [publishSession, runMutation])

  const login = useCallback((input: LoginInput) => runMutation(async (generation) => {
    const result = await clientRef.current.login(input)
    const session = readSessionResult(result)
    if (generation !== mutationGenerationRef.current || !mountedRef.current) throw new AuthOperationSupersededError()
    publishSession(session.user, session.expiresAt, false)
    mutationGenerationRef.current += 1
    return session.user
  }), [publishSession, runMutation])

  const logout = useCallback(() => {
    const previousKey = sessionKeyRef.current
    const previousId = currentUserRef.current?.id ?? null
    return runMutation(async (generation) => {
      logoutPendingRef.current = true
      try {
        await clientRef.current.logout(previousId ?? undefined)
        // A refresh or newer mutation may have superseded this request while
        // the server was processing it. Only the current successful logout may
        // clear the active identity and notify progress cleanup.
        if (!mountedRef.current || mutationGenerationRef.current !== generation) throw new AuthOperationSupersededError()
        mutationGenerationRef.current += 1
        sessionKeyRef.current = null
        currentUserRef.current = null
        clearCache()
        notifyCleared(previousKey, previousId)
        publish({ kind: 'signed-out' })
      } finally {
        logoutPendingRef.current = false
      }
    })
  }, [clearCache, notifyCleared, publish, runMutation])

  const resubmit = useCallback((reason: string) => {
    const expectedUserId = currentUserRef.current?.id ?? undefined
    return runMutation(async (generation) => {
      const current = stateRef.current
      if (current.kind !== 'authenticated') throw new ApiError(401, 'unauthorized', '请先登录')
      const user = readResubmittedUser(await clientRef.current.resubmit(reason, expectedUserId))
      if (generation !== mutationGenerationRef.current || !mountedRef.current) throw new AuthOperationSupersededError()
      if (user.id !== current.user.id || currentUserRef.current?.id !== current.user.id) throw invalidResponse()
      if (!isFutureExpiry(current.expiresAt, nowRef.current)) {
        clearCurrent(true)
        throw new ApiError(401, 'session_expired', '登录已过期，请重新登录')
      }
      publish({ ...current, user, offline: false })
      writeCache(user, current.expiresAt)
      mutationGenerationRef.current += 1
      return user
    })
  }, [clearCurrent, publish, runMutation, writeCache])

  const clearError = useCallback(() => {
    if (mountedRef.current) setError(null)
  }, [])

  const actions = useMemo<AuthActions>(() => ({ register, login, logout, resubmit, refresh, clearError }), [clearError, login, logout, refresh, register, resubmit])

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
      // The logout request owns any auth invalidation it may emit. A failed
      // request must remain retryable with the current local identity intact.
      if (code === 'account_changed') {
        void revalidateExternalIdentity(true).catch(() => undefined)
        return
      }
      if (logoutPendingRef.current) return
      if (code === 'unauthorized') {
        void revalidateUnauthorized().catch(() => undefined)
      } else if ((code === 'account_not_approved' || code === 'admin_forbidden') && currentUserRef.current !== null) {
        void refreshRef.current().catch(() => undefined)
      }
    })
    return unsubscribe
  }, [revalidateExternalIdentity, revalidateUnauthorized, resources.transport])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onOnline = () => { void refreshRef.current().catch(() => undefined) }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const revalidate = () => {
      if (stateRef.current.kind !== 'authenticated') return
      void refreshRef.current().catch(() => undefined)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') revalidate()
    }
    window.addEventListener('focus', revalidate)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', revalidate)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACCOUNT_CACHE_KEY) {
        const cached = parseCache(event.newValue)
        const nextId = cached?.user.id ?? null
        const currentId = currentUserRef.current?.id ?? null
        const sameCurrentIdentity = currentId !== null && nextId === currentId
        const samePendingCache = currentId === null && nextId === cacheIdentityRef.current
        cacheGenerationRef.current += 1
        cacheIdentityRef.current = nextId
        if (sameCurrentIdentity || samePendingCache) return
        void revalidateExternalIdentity(true).catch(() => undefined)
        return
      }
      if (event.key === null) {
        const shouldRevalidate = currentUserRef.current !== null
          || cacheIdentityRef.current !== undefined
          || stateRef.current.kind === 'loading'
        cacheGenerationRef.current += 1
        cacheIdentityRef.current = null
        if (shouldRevalidate) void revalidateExternalIdentity(true).catch(() => undefined)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [revalidateExternalIdentity])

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

/** Shell decorations can be rendered in isolated layout tests without an account provider. */
export const useOptionalAuth = (): AuthContextValue | null => useContext(AuthContext)
