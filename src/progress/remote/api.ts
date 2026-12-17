import { getApiTransport, type ApiTransport } from '../../api/client'
import { isProgressStateV2 } from '../migrations'
import type { ProgressState } from '../types'

export type ProgressImportChoice = 'local' | 'cloud'

export interface ProgressEnvelope {
  readonly state: ProgressState
  readonly revision: number
  readonly importChoice: ProgressImportChoice | null
  readonly isInitial: boolean
}

export interface ProgressApi {
  load(): Promise<ProgressEnvelope>
  save(baseRevision: number, state: ProgressState): Promise<ProgressEnvelope>
  decideImport(choice: ProgressImportChoice, state?: ProgressState): Promise<ProgressEnvelope>
  reset(baseRevision: number): Promise<ProgressEnvelope>
}

export type ProgressProtocolErrorCode =
  | 'invalid_progress_response'
  | 'invalid_progress_state'
  | 'invalid_base_revision'
  | 'invalid_import_choice'
  | 'invalid_input'

/** A malformed progress payload is a protocol failure, not a usable cloud state. */
export class ProgressProtocolError extends Error {
  readonly code: ProgressProtocolErrorCode

  constructor(code: ProgressProtocolErrorCode) {
    super(code)
    this.name = 'ProgressProtocolError'
    this.code = code
  }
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
  try {
    const prototype = Object.getPrototypeOf(value)
    return prototype === Object.prototype || prototype === null
  } catch {
    return false
  }
}

const enumerableKeys = (value: UnknownRecord): string[] | null => {
  try {
    const ownKeys = Reflect.ownKeys(value)
    if (ownKeys.some((key) => typeof key !== 'string' || !Object.prototype.propertyIsEnumerable.call(value, key))) {
      return null
    }
    return Object.keys(value)
  } catch {
    return null
  }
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

const isStrictDictionary = (
  value: unknown,
  item: (value: unknown) => boolean,
): value is Record<string, unknown> => {
  if (!isPlainRecord(value) || enumerableKeys(value) === null) return false
  return Object.values(value).every(item)
}

const isStrictQuestion = (value: unknown): boolean => (
  hasExactKeys(value, QUESTION_KEYS)
  && isStrictDictionary((value as UnknownRecord).submissionsByDate, (count) => typeof count === 'number')
)

const isStrictChallenge = (value: unknown): boolean => hasExactKeys(value, CHALLENGE_KEYS)
const isStrictMistake = (value: unknown): boolean => hasExactKeys(value, MISTAKE_KEYS)
const isStrictActivity = (value: unknown): boolean => hasExactKeys(value, ACTIVITY_KEYS)

const isStrictSubject = (value: unknown): boolean => hasExactKeys(value, SUBJECT_KEYS)

const isStrictLedgerEntry = (value: unknown): boolean => {
  if (!hasAllowedKeys(value, LEDGER_REQUIRED_KEYS, LEDGER_ALLOWED_KEYS)) return false
  const entry = value as UnknownRecord
  return entry.subject === undefined || isStrictSubject(entry.subject)
}

/**
 * The shared state validator checks semantics, while this boundary additionally
 * rejects unknown keys so a response from a different schema cannot be treated
 * as a valid account snapshot.
 */
export const isStrictProgressState = (value: unknown): value is ProgressState => {
  if (!isProgressStateV2(value) || !hasExactKeys(value, ROOT_KEYS)) return false
  const state = value as UnknownRecord
  return isStrictDictionary(state.questions, isStrictQuestion)
    && isStrictDictionary(state.challenges, isStrictChallenge)
    && isStrictDictionary(state.mistakes, isStrictMistake)
    && isStrictDictionary(state.ledger, isStrictLedgerEntry)
    && isStrictDictionary(state.activity, isStrictActivity)
}

const isSafeRevision = (value: unknown): value is number => (
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
)

export const isProgressEnvelope = (value: unknown): value is ProgressEnvelope => {
  if (!hasExactKeys(value, ['state', 'revision', 'importChoice', 'isInitial'])) return false
  const envelope = value as UnknownRecord
  if (!isStrictProgressState(envelope.state) || !isSafeRevision(envelope.revision)) return false
  if (envelope.importChoice !== null && envelope.importChoice !== 'local' && envelope.importChoice !== 'cloud') return false
  return typeof envelope.isInitial === 'boolean'
    && envelope.state.revision === envelope.revision
    && envelope.isInitial === (envelope.revision === 0)
}

export const validateProgressEnvelope = (value: unknown): ProgressEnvelope => {
  if (!isProgressEnvelope(value)) throw new ProgressProtocolError('invalid_progress_response')
  return value
}

const assertState = (value: ProgressState): void => {
  if (!isStrictProgressState(value)) throw new ProgressProtocolError('invalid_progress_state')
}

const assertRevision = (value: number): void => {
  if (!isSafeRevision(value)) throw new ProgressProtocolError('invalid_base_revision')
}

const jsonInit = (method: 'PUT' | 'POST', body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

const response = async (transport: ApiTransport, path: string, init?: RequestInit): Promise<ProgressEnvelope> => (
  validateProgressEnvelope(await transport.request<unknown>(path, init))
)

export const createProgressApi = (transport: ApiTransport = getApiTransport()): ProgressApi => ({
  load: () => response(transport, '/api/progress', { method: 'GET' }),

  save: (baseRevision, state) => {
    assertRevision(baseRevision)
    assertState(state)
    return response(transport, '/api/progress', jsonInit('PUT', { baseRevision, state }))
  },

  decideImport: (choice, state) => {
    if (choice !== 'local' && choice !== 'cloud') throw new ProgressProtocolError('invalid_import_choice')
    if (choice === 'local') {
      if (state === undefined) throw new ProgressProtocolError('invalid_input')
      assertState(state)
      return response(transport, '/api/progress/import', jsonInit('POST', { choice, state }))
    }
    if (state !== undefined) throw new ProgressProtocolError('invalid_input')
    return response(transport, '/api/progress/import', jsonInit('POST', { choice }))
  },

  reset: (baseRevision) => {
    assertRevision(baseRevision)
    return response(transport, '/api/progress/reset', jsonInit('POST', { baseRevision }))
  },
})

export const createProgressClient = createProgressApi
