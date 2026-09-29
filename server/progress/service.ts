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

type UnknownRecord = Record<string, unknown>

const ROOT_KEYS = [
  'version', 'revision', 'questions', 'challenges', 'mistakes', 'lastRoute',
  'legacyXp', 'xp', 'gems', 'freezes', 'ledger', 'activity', 'streak',
  'cycleId', 'lastLearningDate', 'activatedOn', 'lastObservedDate', 'settledThrough',
] as const

const QUESTION_KEYS = ['attempts', 'completed', 'firstCompletedOn', 'earnedXp', 'submissionsByDate'] as const
const CHALLENGE_KEYS = ['completed', 'completedOn'] as const
const MISTAKE_KEYS = ['status', 'firstErrorOn', 'lastErrorOn', 'masteredOn'] as const
const ACTIVITY_KEYS = ['kind', 'source'] as const
const LEDGER_REQUIRED_KEYS = ['key', 'kind', 'date', 'xp', 'gems', 'freezes'] as const
const LEDGER_ALLOWED_KEYS = [...LEDGER_REQUIRED_KEYS, 'subject', 'cycleId', 'milestoneDays'] as const
const SUBJECT_KEYS = ['kind', 'id'] as const

const isPlainRecord = (value: unknown): value is UnknownRecord => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const enumerableKeys = (value: UnknownRecord): string[] | null => {
  const ownKeys = Reflect.ownKeys(value)
  if (ownKeys.some((key) => typeof key !== 'string' || !Object.prototype.propertyIsEnumerable.call(value, key))) {
    return null
  }
  return Object.keys(value)
}

const hasExactKeys = (value: unknown, expected: readonly string[]): value is UnknownRecord => {
  if (!isPlainRecord(value)) return false
  const keys = enumerableKeys(value)
  if (keys === null || keys.length !== expected.length) return false
  const expectedKeys = new Set(expected)
  return keys.every((key) => expectedKeys.has(key))
}

const hasAllowedKeys = (
  value: unknown,
  required: readonly string[],
  allowed: readonly string[],
): value is UnknownRecord => {
  if (!isPlainRecord(value)) return false
  const keys = enumerableKeys(value)
  if (keys === null) return false
  const allowedKeys = new Set(allowed)
  return keys.every((key) => allowedKeys.has(key))
    && required.every((key) => keys.includes(key))
}

const projectDictionary = <T>(
  value: unknown,
  project: (item: unknown) => T | null,
): Record<string, T> | null => {
  if (!isPlainRecord(value) || enumerableKeys(value) === null) return null
  const result: Record<string, T> = {}
  for (const [key, item] of Object.entries(value)) {
    const projected = project(item)
    if (projected === null) return null
    result[key] = projected
  }
  return result
}

const projectNumberDictionary = (value: unknown): Record<string, number> | null => (
  projectDictionary(value, (item) => typeof item === 'number' ? item : null)
)

const projectQuestion = (value: unknown): UnknownRecord | null => {
  if (!hasExactKeys(value, QUESTION_KEYS)) return null
  const question = value as UnknownRecord
  const submissionsByDate = projectNumberDictionary(question.submissionsByDate)
  if (submissionsByDate === null) return null
  return {
    attempts: question.attempts,
    completed: question.completed,
    firstCompletedOn: question.firstCompletedOn,
    earnedXp: question.earnedXp,
    submissionsByDate,
  }
}

const projectChallenge = (value: unknown): UnknownRecord | null => {
  if (!hasExactKeys(value, CHALLENGE_KEYS)) return null
  const challenge = value as UnknownRecord
  return { completed: challenge.completed, completedOn: challenge.completedOn }
}

const projectMistake = (value: unknown): UnknownRecord | null => {
  if (!hasExactKeys(value, MISTAKE_KEYS)) return null
  const mistake = value as UnknownRecord
  return {
    status: mistake.status,
    firstErrorOn: mistake.firstErrorOn,
    lastErrorOn: mistake.lastErrorOn,
    masteredOn: mistake.masteredOn,
  }
}

const projectSubject = (value: unknown): UnknownRecord | null => {
  if (!hasExactKeys(value, SUBJECT_KEYS)) return null
  const subject = value as UnknownRecord
  return { kind: subject.kind, id: subject.id }
}

const projectLedgerEntry = (value: unknown): UnknownRecord | null => {
  if (!hasAllowedKeys(value, LEDGER_REQUIRED_KEYS, LEDGER_ALLOWED_KEYS)) return null
  const entry = value as UnknownRecord
  const projected: UnknownRecord = {
    key: entry.key,
    kind: entry.kind,
    date: entry.date,
    xp: entry.xp,
    gems: entry.gems,
    freezes: entry.freezes,
  }
  if (entry.subject !== undefined) {
    const subject = projectSubject(entry.subject)
    if (subject === null) return null
    projected.subject = subject
  }
  if (entry.cycleId !== undefined) projected.cycleId = entry.cycleId
  if (entry.milestoneDays !== undefined) projected.milestoneDays = entry.milestoneDays
  return projected
}

const projectActivity = (value: unknown): UnknownRecord | null => {
  if (!hasExactKeys(value, ACTIVITY_KEYS)) return null
  const activity = value as UnknownRecord
  return { kind: activity.kind, source: activity.source }
}

const canonicalizeProgressState = (value: unknown): ProgressState | null => {
  try {
    if (!isProgressStateV2(value) || !hasExactKeys(value, ROOT_KEYS)) return null
    const state = value as UnknownRecord
    const questions = projectDictionary(state.questions, projectQuestion)
    const challenges = projectDictionary(state.challenges, projectChallenge)
    const mistakes = projectDictionary(state.mistakes, projectMistake)
    const ledger = projectDictionary(state.ledger, projectLedgerEntry)
    const activity = projectDictionary(state.activity, projectActivity)
    if (questions === null || challenges === null || mistakes === null || ledger === null || activity === null) {
      return null
    }
    return {
      version: state.version,
      revision: state.revision,
      questions,
      challenges,
      mistakes,
      lastRoute: state.lastRoute,
      legacyXp: state.legacyXp,
      xp: state.xp,
      gems: state.gems,
      freezes: state.freezes,
      ledger,
      activity,
      streak: state.streak,
      cycleId: state.cycleId,
      lastLearningDate: state.lastLearningDate,
      activatedOn: state.activatedOn,
      lastObservedDate: state.lastObservedDate,
      settledThrough: state.settledThrough,
    } as unknown as ProgressState
  } catch {
    return null
  }
}

const assertProgressState = (value: unknown): ProgressState => {
  const canonical = canonicalizeProgressState(value)
  if (canonical === null) throw new ProgressDomainError('invalid_progress_state')
  return canonical
}

const serializeProgressState = (state: ProgressState): string => {
  const canonical = assertProgressState(state)
  let payload: string | undefined
  try { payload = JSON.stringify(canonical) } catch { throw new ProgressDomainError('invalid_progress_state') }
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
  const canonical = canonicalizeProgressState(value)
  if (canonical === null || canonical.revision !== snapshot.revision) {
    throw new ProgressDomainError('invalid_progress_snapshot')
  }
  return canonical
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
    const candidateState = assertProgressState(candidate)
    return withTransaction(database, () => {
      assertApproved(userId)
      const current = requireCurrent(userId)
      if (current.record.revision !== baseRevision) throw new ProgressDomainError('progress_conflict')
      const next = assertProgressState({ ...candidateState, revision: current.record.revision + 1 })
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
    const candidateState = choice === 'local' ? assertProgressState(candidate) : null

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
        next = assertProgressState({ ...candidateState, revision: current.record.revision + 1 })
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
      const next = assertProgressState({ ...initial, revision: current.record.revision + 1 })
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
