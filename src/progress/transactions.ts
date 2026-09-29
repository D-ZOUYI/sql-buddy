import { createInitialProgress } from './rules'
import type { ProgressStorage } from './storage'
import type { LocalDate, ProgressPersistence, ProgressState } from './types'

export { ProgressWriteError, type ProgressWriteErrorCode } from './types'

export const PROGRESS_LOCK_NAME = 'sql-buddy-progress-v2'

export interface LockLike {
  request<T>(name: string, callback: () => Promise<T> | T): Promise<T>
}

export interface TransactionOutcome<T> extends ProgressPersistence {
  readonly result: T
}

export interface ProgressCoordinator {
  run<T>(
    today: LocalDate,
    reduce: (latest: ProgressState) => { state: ProgressState; result: T },
  ): Promise<TransactionOutcome<T>>
  reset(today: LocalDate): Promise<ProgressPersistence>
  reload(today: LocalDate): Promise<ProgressPersistence>
}

export const createProgressCoordinator = (
  storage: ProgressStorage,
  lock: LockLike | null,
  requireSharedLock: boolean,
): ProgressCoordinator => {
  let tail: Promise<void> = Promise.resolve()
  let degraded = requireSharedLock && lock === null
  let memoryState: ProgressState | null = null

  const enqueue = <T,>(operation: () => Promise<T>): Promise<T> => {
    const pending = tail.then(operation, operation)
    tail = pending.then(() => undefined, () => undefined)
    return pending
  }

  const memory = (today: LocalDate): ProgressState => {
    if (memoryState) return memoryState
    memoryState = storage.load(today, true).state
    return memoryState
  }

  const withoutSharedWrite = async <T,>(today: LocalDate, operation: (latest: ProgressState) => T): Promise<T> =>
    operation(memory(today))

  const guarded = async <T,>(
    today: LocalDate,
    sharedOperation: () => Promise<T> | T,
    memoryOperation: (latest: ProgressState) => T,
  ): Promise<T> => {
    if (degraded) return withoutSharedWrite(today, memoryOperation)
    if (!lock) return sharedOperation()
    let entered = false
    try {
      return await lock.request(PROGRESS_LOCK_NAME, () => {
        entered = true
        return sharedOperation()
      })
    } catch (error) {
      if (entered || !requireSharedLock) throw error
      degraded = true
      return withoutSharedWrite(today, memoryOperation)
    }
  }

  const reduceMemory = <T,>(
    latest: ProgressState,
    reduce: (state: ProgressState) => { state: ProgressState; result: T },
  ): TransactionOutcome<T> => {
    const reduced = reduce(latest)
    const state = reduced.state === latest
      ? latest
      : { ...reduced.state, revision: latest.revision + 1 }
    memoryState = state
    return { state, persistent: false, result: reduced.result }
  }

  const run = <T,>(
    today: LocalDate,
    reduce: (latest: ProgressState) => { state: ProgressState; result: T },
  ): Promise<TransactionOutcome<T>> => enqueue(() => guarded(
    today,
    () => {
      const loaded = storage.load(today, true)
      const reduced = reduce(loaded.state)
      if (reduced.state === loaded.state) {
        memoryState = loaded.state
        return { ...loaded, result: reduced.result }
      }
      const next = { ...reduced.state, revision: loaded.state.revision + 1 }
      const saved = storage.save(next)
      memoryState = saved.state
      return { ...saved, result: reduced.result }
    },
    (latest) => reduceMemory(latest, reduce),
  ))

  const reset = (today: LocalDate): Promise<ProgressPersistence> => enqueue(() => guarded(
    today,
    () => {
      const result = storage.reset(today)
      memoryState = result.state
      return result
    },
    () => {
      memoryState = createInitialProgress(today)
      return { state: memoryState, persistent: false }
    },
  ))

  const reload = (today: LocalDate): Promise<ProgressPersistence> => enqueue(() => guarded(
    today,
    () => {
      const result = storage.load(today, true)
      memoryState = result.state
      return result
    },
    (latest) => ({ state: latest, persistent: false }),
  ))

  return { run, reset, reload }
}
