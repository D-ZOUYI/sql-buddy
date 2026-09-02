import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { completeChallenge, createInitialProgress, recordHint, recordSubmission } from './rules'
import { createProgressStorage, type ProgressStorage } from './storage'
import type { ProgressPersistence, ProgressState, StorageLike } from './types'

export interface ProgressActions {
  submit(questionId: string, correct: boolean): void
  hint(questionId: string): void
  completeChallenge(chapterId: string): void
  setLastRoute(route: string | null): void
}

export interface ProgressContextValue {
  readonly state: ProgressState
  readonly actions: ProgressActions
  readonly reset: () => void
  readonly persistent: boolean
  readonly persistencePending: boolean
  readonly persistenceWarning: boolean
}

export interface ProgressProviderProps {
  readonly children: ReactNode
  readonly storage?: StorageLike
  /** A UI-boundary clock; rules receive its formatted date and never read time themselves. */
  readonly clock?: () => Date
}

type PersistenceOperation = {
  readonly revision: number
  readonly kind: 'save' | 'reset'
}

type ProviderState = ProgressPersistence & {
  readonly operation: PersistenceOperation | null
}

const ProgressContext = createContext<ProgressContextValue | null>(null)

const defaultClock = (): Date => new Date()

const defaultStorage = (): StorageLike | undefined => {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

const localDate = (date: Date): string => {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export const ProgressProvider = ({ children, storage, clock = defaultClock }: ProgressProviderProps) => {
  const clockRef = useRef(clock)
  clockRef.current = clock
  const storeRef = useRef<ProgressStorage | null>(null)
  if (storeRef.current === null) {
    storeRef.current = createProgressStorage(storage ?? defaultStorage(), () => clock().getTime())
  }
  const store = storeRef.current
  const revisionRef = useRef(0)
  const persistedRevisionRef = useRef(0)
  const [persistence, setPersistence] = useState<ProviderState>(() => ({ ...store.load(), operation: null }))

  const transition = useCallback((update: (state: ProgressState, today: string) => ProgressState) => {
    const today = localDate(clockRef.current())
    const revision = revisionRef.current + 1
    revisionRef.current = revision
    setPersistence((current) => {
      const state = update(current.state, today)
      if (state === current.state) return current
      return { ...current, state, operation: { revision, kind: 'save' } }
    })
  }, [])

  const submit = useCallback((questionId: string, correct: boolean) => {
    transition((state, today) => recordSubmission(state, { questionId, correct, localDate: today }))
  }, [transition])
  const hint = useCallback((questionId: string) => {
    transition((state, today) => recordHint(state, questionId, today))
  }, [transition])
  const finishChallenge = useCallback((chapterId: string) => {
    transition((state, today) => completeChallenge(state, chapterId, today))
  }, [transition])
  const setLastRoute = useCallback((route: string | null) => {
    transition((state) => state.lastRoute === route ? state : { ...state, lastRoute: route })
  }, [transition])
  const actions = useMemo<ProgressActions>(() => ({
    submit,
    hint,
    completeChallenge: finishChallenge,
    setLastRoute,
  }), [finishChallenge, hint, setLastRoute, submit])

  const reset = useCallback(() => {
    const revision = revisionRef.current + 1
    revisionRef.current = revision
    setPersistence((current) => ({
      ...current,
      state: createInitialProgress(),
      operation: { revision, kind: 'reset' },
    }))
  }, [])

  useEffect(() => {
    const operation = persistence.operation
    if (operation === null || operation.revision <= persistedRevisionRef.current) return
    persistedRevisionRef.current = operation.revision
    const result = operation.kind === 'reset' ? store.reset() : store.save(persistence.state)
    setPersistence((current) => {
      if (current.operation?.revision !== operation.revision) {
        return current.persistent === result.persistent ? current : { ...current, persistent: result.persistent }
      }
      return { ...current, persistent: result.persistent, operation: null }
    })
  }, [persistence.operation, persistence.state, store])

  const value = useMemo<ProgressContextValue>(() => ({
    state: persistence.state,
    actions,
    reset,
    persistent: persistence.persistent,
    persistencePending: persistence.operation !== null,
    persistenceWarning: !persistence.persistent,
  }), [actions, persistence.operation, persistence.persistent, persistence.state, reset])

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>
}

export const useProgress = (): ProgressContextValue => {
  const value = useContext(ProgressContext)
  if (value === null) throw new Error('useProgress must be used within a ProgressProvider')
  return value
}
