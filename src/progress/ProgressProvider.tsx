import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { beijingDate, millisecondsToMidnight } from './growth/dates'
import { purchaseFreeze as exchangeFreeze } from './growth/shop'
import { settleStreak } from './growth/streak'
import { claimDailyQuests as claimQuestBonus, type DailyQuestClaimResult } from './quests/daily-quests'
import { finishChallenge, recordHint, submitProgress } from './rules'
import { PROGRESS_STORAGE_KEY, createProgressStorage } from './storage'
import { createProgressCoordinator, type LockLike, type ProgressCoordinator } from './transactions'
import { ProgressWriteError } from './types'
import type {
  ProgressActionResult, ProgressPersistence, ProgressState, PurchaseActionResult, StorageLike,
} from './types'

export interface ProgressActions {
  submit(questionId: string, correct: boolean): Promise<ProgressActionResult>
  hint(questionId: string): Promise<ProgressActionResult>
  viewAnswer(questionId: string): Promise<ProgressActionResult>
  completeChallenge(chapterId: string): Promise<ProgressActionResult>
  purchaseFreeze(actionId: string): Promise<PurchaseActionResult>
  claimDailyQuests(): Promise<DailyQuestClaimResult>
  setLastRoute(route: string | null): Promise<ProgressActionResult>
  settle(): Promise<ProgressActionResult>
}

export interface ProgressContextValue {
  readonly state: ProgressState
  readonly actions: ProgressActions
  readonly reset: () => Promise<void>
  readonly persistent: boolean
  readonly persistencePending: boolean
  readonly persistenceWarning: boolean
  readonly clockWarning: boolean
  readonly readOnly: boolean
  readonly actionError: string | null
}

export interface ProgressProviderResources {
  readonly initial: ProgressPersistence
  readonly coordinator: ProgressCoordinator
  readonly writable: boolean
}

export interface ProgressProviderProps {
  readonly children: ReactNode
  readonly storage?: StorageLike
  /** Stable remote/local transaction resources; remount to switch identity or write mode. */
  readonly resources?: ProgressProviderResources
  /** A UI-boundary clock; rules receive its Beijing date and never read time themselves. */
  readonly clock?: () => Date
}

const ProgressContext = createContext<ProgressContextValue | null>(null)
const defaultClock = (): Date => new Date()

const defaultStorage = (): StorageLike | undefined => {
  if (typeof window === 'undefined') return undefined
  try { return window.localStorage } catch { return undefined }
}

const defaultLock = (): LockLike | null => {
  if (typeof navigator === 'undefined' || !navigator.locks) return null
  return {
    request: <T,>(name: string, callback: () => Promise<T> | T) =>
      new Promise<T>((resolve, reject) => {
        void navigator.locks.request(name, async () => { resolve(await callback()) }).catch(reject)
      }),
  }
}

const settleAction = (state: ProgressState, today: string): ProgressActionResult => {
  try {
    const growth = settleStreak(state, today)
    const next = growth === state ? state : { ...state, ...growth }
    return { accepted: true, state: next, receipt: null }
  } catch (error) {
    if (error instanceof Error && error.message === 'clock-backward') {
      return { accepted: false, state, reason: 'clock-backward' }
    }
    throw error
  }
}

const actionErrorCode = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') return error.code
  if (error instanceof Error && error.message.trim() !== '') return error.message
  return 'unknown'
}

export const ProgressProvider = ({ children, storage, resources, clock = defaultClock }: ProgressProviderProps) => {
  const clockRef = useRef(clock)
  clockRef.current = clock
  const resourcesRef = useRef<ProgressProviderResources | null>(null)
  if (resourcesRef.current === null) {
    if (resources !== undefined) {
      resourcesRef.current = resources
    } else {
      const adapter = storage ?? defaultStorage()
      const today = beijingDate(clock())
      const store = createProgressStorage(adapter, () => clockRef.current().getTime(), () => beijingDate(clockRef.current()))
      resourcesRef.current = {
        initial: store.load(today),
        coordinator: createProgressCoordinator(
          store,
          storage === undefined ? defaultLock() : null,
          storage === undefined && adapter !== undefined,
        ),
        writable: true,
      }
    }
  }
  const { coordinator, initial, writable } = resourcesRef.current
  const [persistence, setPersistence] = useState<ProgressPersistence>(initial)
  const [pendingCount, setPendingCount] = useState(0)
  const [clockWarning, setClockWarning] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const mountedRef = useRef(true)

  const begin = useCallback(() => {
    if (mountedRef.current) setPendingCount((count) => count + 1)
  }, [])
  const end = useCallback(() => {
    if (mountedRef.current) setPendingCount((count) => Math.max(0, count - 1))
  }, [])
  const publish = useCallback((next: ProgressPersistence) => {
    if (mountedRef.current) setPersistence(next)
  }, [])
  const ensureWritable = useCallback(() => {
    if (writable) return
    const error = new ProgressWriteError('offline_readonly')
    if (mountedRef.current) setActionError(error.code)
    throw error
  }, [writable])
  const observe = useCallback((result: ProgressActionResult) => {
    if (!mountedRef.current) return
    if (result.accepted) {
      setClockWarning(false)
      setActionError(null)
    }
    else if (result.reason === 'clock-backward') setClockWarning(true)
  }, [])

  const runAction = useCallback(async (
    reduce: (latest: ProgressState, today: string) => ProgressActionResult,
  ): Promise<ProgressActionResult> => {
    ensureWritable()
    const today = beijingDate(clockRef.current())
    begin()
    try {
      const outcome = await coordinator.run(today, (latest) => {
        const result = reduce(latest, today)
        return { state: result.state, result }
      })
      const result: ProgressActionResult = outcome.result.accepted
        ? { ...outcome.result, state: outcome.state }
        : { ...outcome.result, state: outcome.state }
      publish(outcome)
      observe(result)
      return result
    } catch (error) {
      if (mountedRef.current) setActionError(actionErrorCode(error))
      throw error
    } finally {
      end()
    }
  }, [begin, coordinator, end, ensureWritable, observe, publish])

  const submit = useCallback((questionId: string, correct: boolean) => runAction((state, today) =>
    submitProgress(state, { questionId, correct, localDate: today })), [runAction])

  const hint = useCallback((questionId: string) => runAction((state, today) => {
    const settled = settleAction(state, today)
    if (!settled.accepted) return settled
    return { accepted: true, state: recordHint(settled.state, questionId, today), receipt: null }
  }), [runAction])

  const completeChallenge = useCallback((chapterId: string) => runAction((state, today) =>
    finishChallenge(state, chapterId, today)), [runAction])

  const viewAnswer = useCallback((questionId: string) => runAction((state, today) => {
    // Re-check the latest snapshot inside the transaction: another device may
    // have completed/mastered this question while its confirmation was open.
    if (state.questions[questionId]?.completed) return { accepted: true, state, receipt: null }
    const settled = settleAction(state, today)
    if (!settled.accepted) return settled
    return { accepted: true, state: recordHint(settled.state, questionId, today), receipt: null }
  }), [runAction])

  const setLastRoute = useCallback((route: string | null) => runAction((state, today) => {
    const settled = settleAction(state, today)
    if (!settled.accepted) return settled
    const next = settled.state.lastRoute === route ? settled.state : { ...settled.state, lastRoute: route }
    return { accepted: true, state: next, receipt: null }
  }), [runAction])

  const settle = useCallback(() => runAction(settleAction), [runAction])

  const purchaseFreeze = useCallback(async (actionId: string): Promise<PurchaseActionResult> => {
    ensureWritable()
    const today = beijingDate(clockRef.current())
    begin()
    try {
      const outcome = await coordinator.run(today, (latest) => {
        const purchased = exchangeFreeze(latest, today, actionId)
        const state = purchased.state === latest ? latest : { ...latest, ...purchased.state }
        return { state, result: purchased }
      })
      publish(outcome)
      if (mountedRef.current) {
        setClockWarning(false)
        setActionError(null)
      }
      return { ...outcome.result, state: outcome.state }
    } catch (error) {
      if (error instanceof Error && error.message === 'clock-backward' && mountedRef.current) setClockWarning(true)
      if (mountedRef.current) setActionError(actionErrorCode(error))
      throw error
    } finally {
      end()
    }
  }, [begin, coordinator, end, ensureWritable, publish])

  const claimDailyQuests = useCallback(async (): Promise<DailyQuestClaimResult> => {
    ensureWritable()
    const today = beijingDate(clockRef.current())
    begin()
    try {
      const outcome = await coordinator.run(today, (latest) => {
        const result = claimQuestBonus(latest, today)
        return { state: result.state, result }
      })
      publish(outcome)
      if (mountedRef.current) {
        setClockWarning(outcome.result.reason === 'clock-backward')
        setActionError(null)
      }
      return { ...outcome.result, state: outcome.state }
    } catch (error) {
      if (mountedRef.current) setActionError(actionErrorCode(error))
      throw error
    } finally {
      end()
    }
  }, [begin, coordinator, end, ensureWritable, publish])

  const actions = useMemo<ProgressActions>(() => ({
    submit, hint, viewAnswer, completeChallenge, purchaseFreeze, claimDailyQuests, setLastRoute, settle,
  }), [claimDailyQuests, completeChallenge, hint, viewAnswer, purchaseFreeze, setLastRoute, settle, submit])

  const reset = useCallback(async () => {
    ensureWritable()
    const today = beijingDate(clockRef.current())
    begin()
    try {
      const result = await coordinator.reset(today)
      publish(result)
      if (mountedRef.current) {
        setClockWarning(false)
        setActionError(null)
      }
    } catch (error) {
      if (mountedRef.current) setActionError(actionErrorCode(error))
      throw error
    } finally {
      end()
    }
  }, [begin, coordinator, end, ensureWritable, publish])

  const reload = useCallback(async () => {
    const today = beijingDate(clockRef.current())
    begin()
    try {
      publish(await coordinator.reload(today))
      if (mountedRef.current) setActionError(null)
    } catch (error) {
      if (mountedRef.current) setActionError(actionErrorCode(error))
      throw error
    } finally {
      end()
    }
  }, [begin, coordinator, end, publish])

  useEffect(() => {
    mountedRef.current = true
    let midnightTimer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    const scheduleMidnight = () => {
      if (cancelled || !writable) return
      const delay = Math.max(25, millisecondsToMidnight(clockRef.current()) + 25)
      midnightTimer = setTimeout(() => {
        void settle().catch(() => undefined).finally(scheduleMidnight)
      }, delay)
    }
    const onVisibility = () => {
      if (writable && document.visibilityState === 'visible') void settle().catch(() => undefined)
    }
    const onFocus = () => { if (writable) void settle().catch(() => undefined) }
    const onStorage = (event: StorageEvent) => {
      if (event.key === PROGRESS_STORAGE_KEY) void reload().catch(() => undefined)
    }
    if (writable) {
      void settle().catch(() => undefined)
      scheduleMidnight()
      document.addEventListener('visibilitychange', onVisibility)
      window.addEventListener('focus', onFocus)
    }
    window.addEventListener('storage', onStorage)
    return () => {
      cancelled = true
      mountedRef.current = false
      if (midnightTimer !== undefined) clearTimeout(midnightTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('storage', onStorage)
    }
  }, [reload, settle, writable])

  const value = useMemo<ProgressContextValue>(() => ({
    state: persistence.state,
    actions,
    reset,
    persistent: persistence.persistent,
    persistencePending: pendingCount > 0,
    persistenceWarning: !persistence.persistent,
    clockWarning,
    readOnly: !writable,
    actionError,
  }), [actionError, actions, clockWarning, pendingCount, persistence, reset, writable])

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>
}

export const useProgress = (): ProgressContextValue => {
  const value = useContext(ProgressContext)
  if (value === null) throw new Error('useProgress must be used within a ProgressProvider')
  return value
}
