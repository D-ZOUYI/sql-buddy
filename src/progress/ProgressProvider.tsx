import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { completeChallenge, recordHint, recordSubmission } from './rules'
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
  readonly persistenceWarning: boolean
}

export interface ProgressProviderProps {
  readonly children: ReactNode
  readonly storage?: StorageLike
  /** A UI-boundary clock; rules receive its formatted date and never read time themselves. */
  readonly clock?: () => Date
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
  const storeRef = useRef<ProgressStorage | null>(null)
  if (storeRef.current === null) {
    storeRef.current = createProgressStorage(storage ?? defaultStorage(), () => clock().getTime())
  }
  const store = storeRef.current
  const [persistence, setPersistence] = useState<ProgressPersistence>(() => store.load())

  const transition = (update: (state: ProgressState, today: string) => ProgressState) => {
    setPersistence((current) => store.save(update(current.state, localDate(clock()))))
  }
  const actions: ProgressActions = {
    submit: (questionId, correct) => transition((state, today) => recordSubmission(state, { questionId, correct, localDate: today })),
    hint: (questionId) => transition((state, today) => recordHint(state, questionId, today)),
    completeChallenge: (chapterId) => transition((state, today) => completeChallenge(state, chapterId, today)),
    setLastRoute: (route) => transition((state) => state.lastRoute === route ? state : { ...state, lastRoute: route }),
  }
  const value = useMemo<ProgressContextValue>(() => ({
    state: persistence.state,
    actions,
    reset: () => setPersistence(store.reset()),
    persistent: persistence.persistent,
    persistenceWarning: !persistence.persistent,
  }), [persistence, store])

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>
}

export const useProgress = (): ProgressContextValue => {
  const value = useContext(ProgressContext)
  if (value === null) throw new Error('useProgress must be used within a ProgressProvider')
  return value
}
