import type { AuthClockDependency } from '../auth/service.js'
import type { SqlBuddyDatabase } from '../db/database.js'
import type { ProgressRepository, ProgressSnapshotRecord, ProgressImportChoice } from '../db/progress.js'
import type { UserRepository } from '../db/users.js'
import { beijingDate } from '../../src/progress/growth/dates.js'
import { isProgressStateV2 } from '../../src/progress/migrations.js'
import { createInitialProgress } from '../../src/progress/rules.js'
import type { ProgressState } from '../../src/progress/types.js'

export interface ProgressEnvelope {
  readonly state: ProgressState
  readonly revision: number
  readonly importChoice: ProgressImportChoice | null
  readonly isInitial: boolean
}

export interface ProgressService {
  load(userId: string): ProgressEnvelope
  save(userId: string, baseRevision: number, candidate: unknown): ProgressEnvelope
  decideImport(userId: string, choice: ProgressImportChoice, candidate?: unknown): ProgressEnvelope
  reset(userId: string, baseRevision: number): ProgressEnvelope
}

export interface ProgressServiceDependencies {
  readonly database: SqlBuddyDatabase
  readonly progress: ProgressRepository
  readonly users: UserRepository
  readonly clock: AuthClockDependency
}

export type ProgressErrorCode =
  | 'account_not_approved'
  | 'invalid_progress_snapshot'
  | 'invalid_progress_state'
  | 'invalid_base_revision'
  | 'invalid_import_choice'
  | 'invalid_input'
  | 'progress_too_large'
  | 'progress_conflict'
  | 'import_already_decided'
  | 'import_requires_initial_progress'
  | 'internal_error'

const messages: Record<ProgressErrorCode, string> = {
  account_not_approved: 'account_not_approved',
  invalid_progress_snapshot: 'invalid_progress_snapshot',
  invalid_progress_state: 'invalid_progress_state',
  invalid_base_revision: 'invalid_base_revision',
  invalid_import_choice: 'invalid_import_choice',
  invalid_input: 'invalid_input',
  progress_too_large: 'progress_too_large',
  progress_conflict: 'progress_conflict',
  import_already_decided: 'import_already_decided',
  import_requires_initial_progress: 'import_requires_initial_progress',
  internal_error: 'internal_error',
}

export class ProgressDomainError extends Error {
  readonly code: ProgressErrorCode

  constructor(code: ProgressErrorCode, message = messages[code]) {
    super(message)
    this.name = 'ProgressDomainError'
    this.code = code
  }
}

export const isProgressDomainError = (error: unknown): error is ProgressDomainError => (
  error instanceof ProgressDomainError
)

const MAX_PROGRESS_PAYLOAD_BYTES = 1_048_576

const withTransaction = <T>(database: SqlBuddyDatabase, operation: () => T): T => {
  database.exec('BEGIN IMMEDIATE')
  try {
    const value = operation()
    database.exec('COMMIT')
    return value
  } catch (error) {
    if (database.isTransaction) {
      try { database.exec('ROLLBACK') } catch { /* preserve the domain error */ }
    }
    throw error
  }
}

const readNow = (clock: AuthClockDependency): Date => {
  const value = typeof clock === 'function' ? clock() : clock.now()
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new ProgressDomainError('internal_error')
  return value
}

const isSafeRevision = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

function assertBaseRevision(value: unknown): asserts value is number {
  if (!isSafeRevision(value)) throw new ProgressDomainError('invalid_base_revision')
}

function assertChoice(value: unknown): asserts value is ProgressImportChoice {
  if (value !== 'local' && value !== 'cloud') throw new ProgressDomainError('invalid_import_choice')
}

function assertProgressState(value: unknown): asserts value is ProgressState {
  let valid = false
  try { valid = isProgressStateV2(value) } catch { valid = false }
  if (!valid) throw new ProgressDomainError('invalid_progress_state')
}

const serializeProgressState = (state: ProgressState): string => {
  let payload: string | undefined
  try { payload = JSON.stringify(state) } catch { throw new ProgressDomainError('invalid_progress_state') }
  if (typeof payload !== 'string') throw new ProgressDomainError('invalid_progress_state')
  if (Buffer.byteLength(payload, 'utf8') > MAX_PROGRESS_PAYLOAD_BYTES) {
    throw new ProgressDomainError('progress_too_large')
  }
  return payload
}

const parseStoredSnapshot = (snapshot: ProgressSnapshotRecord): ProgressState => {
  if (snapshot.schemaVersion !== 2 || Buffer.byteLength(snapshot.payloadJson, 'utf8') > MAX_PROGRESS_PAYLOAD_BYTES) {
    throw new ProgressDomainError('invalid_progress_snapshot')
  }
  let value: unknown
  try { value = JSON.parse(snapshot.payloadJson) as unknown } catch {
    throw new ProgressDomainError('invalid_progress_snapshot')
  }
  let valid = false
  try { valid = isProgressStateV2(value) } catch { valid = false }
  if (!valid || (value as ProgressState).revision !== snapshot.revision) {
    throw new ProgressDomainError('invalid_progress_snapshot')
  }
  return value as ProgressState
}

const envelope = (
  state: ProgressState,
  importChoice: ProgressImportChoice | null,
): ProgressEnvelope => ({
  state,
  revision: state.revision,
  importChoice,
  isInitial: state.revision === 0,
})

const initialSnapshot = (
  userId: string,
  now: Date,
): ProgressSnapshotRecord => {
  const state = createInitialProgress(beijingDate(now))
  return {
    userId,
    schemaVersion: 2,
    revision: 0,
    payloadJson: serializeProgressState(state),
    importChoice: null,
    importDecidedAt: null,
    updatedAt: now.toISOString(),
  }
}

export const createProgressService = (dependencies: ProgressServiceDependencies): ProgressService => {
  const { database, progress, users, clock } = dependencies

  const assertApproved = (userId: string): void => {
    const user = users.findById(userId)
    if (user === null || user.status !== 'approved') throw new ProgressDomainError('account_not_approved')
  }

  const requireCurrent = (userId: string): { readonly record: ProgressSnapshotRecord; readonly state: ProgressState } => {
    const record = progress.findByUser(userId)
    if (record === null) throw new ProgressDomainError('internal_error')
    return { record, state: parseStoredSnapshot(record) }
  }

  const run = <T>(operation: () => T): T => {
    try { return operation() } catch (error) {
      if (isProgressDomainError(error)) throw error
      throw new ProgressDomainError('internal_error')
    }
  }

  const load = (userId: string): ProgressEnvelope => run(() => {
    assertApproved(userId)
    return withTransaction(database, () => {
      assertApproved(userId)
      let current = progress.findByUser(userId)
      if (current === null) {
        const now = readNow(clock)
        progress.insertInitial(initialSnapshot(userId, now))
        current = progress.findByUser(userId)
      }
      if (current === null) throw new ProgressDomainError('internal_error')
      return envelope(parseStoredSnapshot(current), current.importChoice)
    })
  })

  const save = (userId: string, baseRevision: number, candidate: unknown): ProgressEnvelope => run(() => {
    assertApproved(userId)
    assertBaseRevision(baseRevision)
    assertProgressState(candidate)
    return withTransaction(database, () => {
      assertApproved(userId)
      const current = requireCurrent(userId)
      if (current.record.revision !== baseRevision) throw new ProgressDomainError('progress_conflict')
      const next = { ...candidate, revision: current.record.revision + 1 } as ProgressState
      assertProgressState(next)
      const payloadJson = serializeProgressState(next)
      const now = readNow(clock).toISOString()
      const updated: ProgressSnapshotRecord = {
        ...current.record,
        schemaVersion: 2,
        revision: next.revision,
        payloadJson,
        updatedAt: now,
      }
      if (!progress.updateGuarded(updated, current.record.revision)) {
        throw new ProgressDomainError('progress_conflict')
      }
      return envelope(next, updated.importChoice)
    })
  })

  const decideImport = (
    userId: string,
    choice: ProgressImportChoice,
    candidate?: unknown,
  ): ProgressEnvelope => run(() => {
    assertApproved(userId)
    assertChoice(choice)
    if (choice === 'cloud' && candidate !== undefined) throw new ProgressDomainError('invalid_input')
    if (choice === 'local' && candidate === undefined) throw new ProgressDomainError('invalid_progress_state')
    if (choice === 'local') assertProgressState(candidate)

    return withTransaction(database, () => {
      assertApproved(userId)
      const current = requireCurrent(userId)
      if (current.record.importChoice !== null) throw new ProgressDomainError('import_already_decided')
      if (choice === 'local' && current.record.revision !== 0) {
        throw new ProgressDomainError('import_requires_initial_progress')
      }

      let next = current.state
      let payloadJson = current.record.payloadJson
      if (choice === 'local') {
        assertProgressState(candidate)
        next = { ...candidate, revision: current.record.revision + 1 } as ProgressState
        assertProgressState(next)
        payloadJson = serializeProgressState(next)
      }
      const now = readNow(clock).toISOString()
      const updated: ProgressSnapshotRecord = {
        ...current.record,
        schemaVersion: 2,
        revision: next.revision,
        payloadJson,
        importChoice: choice,
        importDecidedAt: now,
        updatedAt: now,
      }
      if (!progress.decideImportGuarded(updated, current.record.revision)) {
        const latest = progress.findByUser(userId)
        if (latest !== null && latest.importChoice !== null) {
          throw new ProgressDomainError('import_already_decided')
        }
        throw new ProgressDomainError('progress_conflict')
      }
      return envelope(next, choice)
    })
  })

  const reset = (userId: string, baseRevision: number): ProgressEnvelope => run(() => {
    assertApproved(userId)
    assertBaseRevision(baseRevision)
    return withTransaction(database, () => {
      assertApproved(userId)
      const current = requireCurrent(userId)
      if (current.record.revision !== baseRevision) throw new ProgressDomainError('progress_conflict')
      const now = readNow(clock)
      const initial = createInitialProgress(beijingDate(now))
      const next = { ...initial, revision: current.record.revision + 1 } as ProgressState
      assertProgressState(next)
      const updated: ProgressSnapshotRecord = {
        ...current.record,
        schemaVersion: 2,
        revision: next.revision,
        payloadJson: serializeProgressState(next),
        updatedAt: now.toISOString(),
      }
      if (!progress.updateGuarded(updated, current.record.revision)) {
        throw new ProgressDomainError('progress_conflict')
      }
      return envelope(next, updated.importChoice)
    })
  })

  return { load, save, decideImport, reset }
}

export const buildProgressService = createProgressService
