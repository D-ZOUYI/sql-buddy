import type { LocalDate, ProgressPersistence, ProgressState } from '../types'
import { ProgressWriteError } from '../types'
import type { ProgressCoordinator, TransactionOutcome } from '../transactions'
import { ProgressProtocolError, type ProgressApi, type ProgressEnvelope } from './api'

export interface RemoteProgressCoordinator extends ProgressCoordinator {
  /** Stop queued work and prevent in-flight results from publishing. */
  dispose(): void
  readonly disposed: boolean
}

export class ProgressCoordinatorDisposedError extends Error {
  readonly code = 'disposed' as const

  constructor() {
    super('disposed')
    this.name = 'ProgressCoordinatorDisposedError'
  }
}

export type RemoteProgressInitial = ProgressState | ProgressPersistence | ProgressEnvelope
export type ProgressCacheWriter = (state: ProgressState) => void | Promise<void> | boolean

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const initialState = (value: RemoteProgressInitial): ProgressState => {
  if (isRecord(value) && 'state' in value) return value.state as ProgressState
  return value as ProgressState
}

const isProgressConflict = (error: unknown): boolean => (
  isRecord(error) && error.code === 'progress_conflict'
)

const successfulWrite = (envelope: ProgressEnvelope, baseRevision: number): ProgressEnvelope => {
  // The API boundary validates coherence. The coordinator additionally refuses
  // an apparently successful response that did not advance the authoritative
  // server revision for a write.
  if (envelope.revision !== baseRevision + 1) throw new ProgressProtocolError('invalid_progress_response')
  return envelope
}

const cacheSafely = (writer: ProgressCacheWriter | undefined, state: ProgressState): void => {
  if (!writer) return
  try {
    const result = writer(state)
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      void (result as Promise<unknown>).catch(() => undefined)
    }
  } catch {
    // Cache is an optional read-only aid. Storage quota/security failures must
    // never make a successful cloud mutation look like a failed write.
  }
}

export const createRemoteProgressCoordinator = (
  api: ProgressApi,
  initial: RemoteProgressInitial,
  saveCache?: ProgressCacheWriter,
): RemoteProgressCoordinator => {
  let tail: Promise<void> = Promise.resolve()
  let state = initialState(initial)
  let disposed = false

  const assertActive = (): void => {
    if (disposed) throw new ProgressCoordinatorDisposedError()
  }

  const enqueue = <T,>(operation: () => Promise<T>): Promise<T> => {
    const pending = tail.then(operation, operation)
    tail = pending.then(() => undefined, () => undefined)
    return pending
  }

  const publish = (envelope: ProgressEnvelope): ProgressState => {
    assertActive()
    state = envelope.state
    cacheSafely(saveCache, state)
    return state
  }

  const outcome = <T,>(next: ProgressState, result: T): TransactionOutcome<T> => ({
    state: next,
    persistent: true,
    result,
  })

  const reduceAndSave = async <T,>(
    today: LocalDate,
    reduce: (latest: ProgressState) => { state: ProgressState; result: T },
  ): Promise<TransactionOutcome<T>> => {
    void today
    assertActive()
    const latest = state
    const reduced = reduce(latest)
    if (reduced.state === latest) return outcome(latest, reduced.result)

    const candidate = { ...reduced.state, revision: latest.revision + 1 }
    try {
      const accepted = successfulWrite(await api.save(latest.revision, candidate), latest.revision)
      assertActive()
      const next = publish(accepted)
      return outcome(next, reduced.result)
    } catch (error) {
      if (!isProgressConflict(error)) throw error
    }

    // A conflict is replayed exactly once against the authoritative snapshot.
    // Keep the loaded snapshot local until the replay write succeeds, so a
    // failed write cannot publish an unearned receipt or cache entry.
    assertActive()
    const loaded = await api.load()
    assertActive()
    const replayed = reduce(loaded.state)
    if (replayed.state === loaded.state) {
      const next = publish(loaded)
      return outcome(next, replayed.result)
    }
    const replayCandidate = { ...replayed.state, revision: loaded.revision + 1 }
    try {
      const accepted = successfulWrite(await api.save(loaded.revision, replayCandidate), loaded.revision)
      assertActive()
      const next = publish(accepted)
      return outcome(next, replayed.result)
    } catch (error) {
      if (isProgressConflict(error)) throw new ProgressWriteError('progress_conflict')
      throw error
    }
  }

  const run = <T,>(
    today: LocalDate,
    reduce: (latest: ProgressState) => { state: ProgressState; result: T },
  ): Promise<TransactionOutcome<T>> => enqueue(() => reduceAndSave(today, reduce))

  const reset = (today: LocalDate): Promise<ProgressPersistence> => enqueue(async () => {
    void today
    assertActive()
    const baseRevision = state.revision
    try {
      const accepted = successfulWrite(await api.reset(baseRevision), baseRevision)
      assertActive()
      const next = publish(accepted)
      return { state: next, persistent: true }
    } catch (error) {
      if (isProgressConflict(error)) throw new ProgressWriteError('progress_conflict')
      throw error
    }
  })

  const reload = (today: LocalDate): Promise<ProgressPersistence> => enqueue(async () => {
    void today
    assertActive()
    const loaded = await api.load()
    assertActive()
    const next = publish(loaded)
    return { state: next, persistent: true }
  })

  const dispose = (): void => { disposed = true }

  return {
    run,
    reset,
    reload,
    dispose,
    get disposed() { return disposed },
  }
}

export const createCloudProgressCoordinator = createRemoteProgressCoordinator
