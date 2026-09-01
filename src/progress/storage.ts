import { createInitialProgress, isValidLocalDate } from './rules'
import type { ChallengeProgress, MistakeProgress, ProgressPersistence, ProgressState, QuestionProgress, StorageLike } from './types'

export const PROGRESS_STORAGE_KEY = 'sql-buddy-progress'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNonNegativeInteger = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0
const isLocalDateOrNull = (value: unknown): value is string | null => value === null || (typeof value === 'string' && isValidLocalDate(value))

const isQuestion = (value: unknown): value is QuestionProgress => isRecord(value)
  && isNonNegativeInteger(value.attempts)
  && typeof value.completed === 'boolean'
  && isLocalDateOrNull(value.firstCompletedOn)
  && isRecord(value.submissionsByDate)
  && Object.entries(value.submissionsByDate).every(([date, count]) => isValidLocalDate(date) && isNonNegativeInteger(count))

const isChallenge = (value: unknown): value is ChallengeProgress => isRecord(value)
  && value.completed === true
  && typeof value.completedOn === 'string'
  && isValidLocalDate(value.completedOn)

const isMistake = (value: unknown): value is MistakeProgress => isRecord(value)
  && (value.status === 'pending' || value.status === 'mastered')
  && typeof value.firstErrorOn === 'string' && isValidLocalDate(value.firstErrorOn)
  && typeof value.lastErrorOn === 'string' && isValidLocalDate(value.lastErrorOn)
  && isLocalDateOrNull(value.masteredOn)

export const isProgressState = (value: unknown): value is ProgressState => isRecord(value)
  && value.version === 1
  && isNonNegativeInteger(value.xp)
  && isNonNegativeInteger(value.streak)
  && isLocalDateOrNull(value.lastLearningDate)
  && isRecord(value.questions) && Object.values(value.questions).every(isQuestion)
  && isRecord(value.challenges) && Object.values(value.challenges).every(isChallenge)
  && isRecord(value.mistakes) && Object.values(value.mistakes).every(isMistake)
  && (value.lastRoute === null || typeof value.lastRoute === 'string')

const asNumber = (value: unknown): number => isNonNegativeInteger(value) ? value : 0
const asDate = (value: unknown): string | null => typeof value === 'string' && isValidLocalDate(value) ? value : null

const migrateVersionZero = (legacy: Record<string, unknown>): ProgressState => {
  const state = createInitialProgress()
  const fallbackDate = asDate(legacy.lastLearningDate) ?? '1970-01-01'
  const attempts = isRecord(legacy.questionAttempts) ? legacy.questionAttempts : {}
  const completedIds = new Set(Array.isArray(legacy.completedQuestions) ? legacy.completedQuestions.filter((id): id is string => typeof id === 'string') : [])
  const questionIds = new Set([...Object.keys(attempts), ...completedIds])
  const questions: Record<string, QuestionProgress> = {}
  for (const questionId of questionIds) {
    const completed = completedIds.has(questionId)
    questions[questionId] = {
      attempts: asNumber(attempts[questionId]),
      completed,
      firstCompletedOn: completed ? fallbackDate : null,
      submissionsByDate: {},
    }
  }
  const completedChallenges = Array.isArray(legacy.completedChallenges)
    ? legacy.completedChallenges.filter((id): id is string => typeof id === 'string')
    : []
  const challenges: Record<string, ChallengeProgress> = Object.fromEntries(completedChallenges.map((id) => [id, { completed: true, completedOn: fallbackDate }]))
  const legacyMistakes = Array.isArray(legacy.mistakes) ? legacy.mistakes.filter((id): id is string => typeof id === 'string') : []
  const mistakes: Record<string, MistakeProgress> = Object.fromEntries(legacyMistakes.map((id) => [id, {
    status: 'pending', firstErrorOn: fallbackDate, lastErrorOn: fallbackDate, masteredOn: null,
  }]))
  return {
    ...state,
    xp: asNumber(legacy.xp),
    streak: asNumber(legacy.streak),
    lastLearningDate: asDate(legacy.lastLearningDate),
    questions,
    challenges,
    mistakes,
    lastRoute: typeof legacy.lastRoute === 'string' ? legacy.lastRoute : null,
  }
}

export interface ProgressStorage {
  load(): ProgressPersistence
  save(state: ProgressState): ProgressPersistence
  reset(): ProgressPersistence
}

export const createProgressStorage = (adapter: StorageLike | undefined, now: () => number): ProgressStorage => {
  let state = createInitialProgress()
  let persistent = adapter !== undefined
  let loaded = false

  const result = (): ProgressPersistence => ({ state, persistent })
  const disableOnError = (operation: () => void): boolean => {
    try {
      operation()
      return true
    } catch {
      persistent = false
      return false
    }
  }
  const clearCorrupt = (raw: string) => {
    if (!adapter) return
    disableOnError(() => adapter.setItem(`${PROGRESS_STORAGE_KEY}-corrupt-${now()}`, raw))
    // Attempt removal even if writing the backup failed; never overwrite the primary first.
    disableOnError(() => adapter.removeItem(PROGRESS_STORAGE_KEY))
  }
  const save = (next: ProgressState): ProgressPersistence => {
    state = next
    loaded = true
    if (adapter && persistent) disableOnError(() => adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state)))
    return result()
  }
  const load = (): ProgressPersistence => {
    if (loaded) return result()
    loaded = true
    if (!adapter || !persistent) return result()
    let raw: string | null = null
    try {
      raw = adapter.getItem(PROGRESS_STORAGE_KEY)
    } catch {
      persistent = false
      return result()
    }
    if (raw === null) return result()
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      clearCorrupt(raw)
      return result()
    }
    if (isProgressState(parsed)) {
      state = parsed
      return result()
    }
    if (isRecord(parsed) && parsed.version === 0) {
      state = migrateVersionZero(parsed)
      if (persistent) disableOnError(() => adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state)))
      return result()
    }
    clearCorrupt(raw)
    return result()
  }
  const reset = (): ProgressPersistence => {
    state = createInitialProgress()
    loaded = true
    if (adapter && persistent) disableOnError(() => adapter.removeItem(PROGRESS_STORAGE_KEY))
    return result()
  }
  return { load, save, reset }
}
