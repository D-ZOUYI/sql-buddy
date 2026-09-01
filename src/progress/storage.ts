import { course } from '../course'
import { createInitialProgress, isValidLocalDate } from './rules'
import type { ChallengeProgress, MistakeProgress, ProgressPersistence, ProgressState, QuestionProgress, StorageLike } from './types'

export const PROGRESS_STORAGE_KEY = 'sql-buddy-progress'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNonNegativeInteger = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0
const isPositiveInteger = (value: unknown): value is number => isNonNegativeInteger(value) && value > 0
const isLocalDateOrNull = (value: unknown): value is string | null => value === null || (typeof value === 'string' && isValidLocalDate(value))

const chapters = course.chapters.map((chapter) => ({ id: chapter.id, questionIds: chapter.questions.map((question) => question.id) }))
const knownQuestionIds = new Set(chapters.flatMap((chapter) => chapter.questionIds))
const knownChapterIds = new Set(chapters.map((chapter) => chapter.id))
const chapterIndexById = new Map(chapters.map((chapter, index) => [chapter.id, index]))
const questionIndexById = new Map(chapters.flatMap((chapter) => chapter.questionIds).map((id, index) => [id, index]))

const isQuestion = (value: unknown): value is QuestionProgress => isRecord(value)
  && isNonNegativeInteger(value.attempts)
  && typeof value.completed === 'boolean'
  && isLocalDateOrNull(value.firstCompletedOn)
  && (value.earnedXp === 0 || value.earnedXp === 10 || value.earnedXp === 15)
  && isRecord(value.submissionsByDate)
  && Object.entries(value.submissionsByDate).every(([date, count]) => isValidLocalDate(date) && isPositiveInteger(count))
  && value.attempts === Object.values(value.submissionsByDate).reduce<number>((total, count) => total + (typeof count === 'number' ? count : 0), 0)
  && (value.completed
    ? value.attempts >= 1 && value.earnedXp >= 10 && typeof value.firstCompletedOn === 'string' && isValidLocalDate(value.firstCompletedOn) && value.submissionsByDate[value.firstCompletedOn] !== undefined
    : value.earnedXp === 0 && value.firstCompletedOn === null)

const isChallenge = (value: unknown): value is ChallengeProgress => isRecord(value)
  && value.completed === true
  && typeof value.completedOn === 'string'
  && isValidLocalDate(value.completedOn)

const isMistake = (value: unknown): value is MistakeProgress => isRecord(value)
  && (value.status === 'pending' || value.status === 'mastered')
  && typeof value.firstErrorOn === 'string' && isValidLocalDate(value.firstErrorOn)
  && typeof value.lastErrorOn === 'string' && isValidLocalDate(value.lastErrorOn)
  && value.firstErrorOn <= value.lastErrorOn
  && (value.status === 'pending'
    ? value.masteredOn === null
    : typeof value.masteredOn === 'string' && isValidLocalDate(value.masteredOn) && value.masteredOn > value.lastErrorOn)

export const isProgressState = (value: unknown): value is ProgressState => {
  if (!isRecord(value)
    || value.version !== 1
    || !isNonNegativeInteger(value.xp)
    || value.xp % 5 !== 0
    || !isNonNegativeInteger(value.streak)
    || !isLocalDateOrNull(value.lastLearningDate)
    || !isRecord(value.questions)
    || !isRecord(value.challenges)
    || !isRecord(value.mistakes)
    || (value.lastRoute !== null && typeof value.lastRoute !== 'string')) return false

  if ((value.lastLearningDate === null) !== (value.streak === 0)) return false
  if (!Object.entries(value.questions).every(([id, question]) => knownQuestionIds.has(id) && isQuestion(question))) return false
  if (!Object.entries(value.mistakes).every(([id, mistake]) => knownQuestionIds.has(id) && isMistake(mistake))) return false

  const questions = value.questions as Record<string, QuestionProgress>
  const challenges = value.challenges as Record<string, ChallengeProgress>
  if (!Object.entries(challenges).every(([id, challenge]) => {
    const index = chapterIndexById.get(id)
    return knownChapterIds.has(id)
      && index !== undefined
      && isChallenge(challenge)
      && chapters[index].questionIds.every((questionId) => questions[questionId]?.completed === true)
      && chapters.slice(0, index).every((chapter) => challenges[chapter.id]?.completed === true)
  })) return false

  const earnedXp = Object.values(questions).reduce((total, question) => total + question.earnedXp, 0)
  if (value.xp !== earnedXp) return false
  return true
}

const asNumber = (value: unknown): number => isNonNegativeInteger(value) ? value : 0
const asDate = (value: unknown): string | null => typeof value === 'string' && isValidLocalDate(value) ? value : null

const migrateVersionZero = (legacy: Record<string, unknown>): ProgressState => {
  const state = createInitialProgress()
  const fallbackDate = asDate(legacy.lastLearningDate) ?? '1970-01-01'
  const attempts = isRecord(legacy.questionAttempts) ? legacy.questionAttempts : {}
  const completedIds = new Set(Array.isArray(legacy.completedQuestions) ? legacy.completedQuestions.filter((id): id is string => typeof id === 'string' && knownQuestionIds.has(id)) : [])
  const questionIds = new Set([...Object.keys(attempts).filter((id) => knownQuestionIds.has(id)), ...completedIds])
  const questions: Record<string, QuestionProgress> = {}
  for (const questionId of questionIds) {
    const completed = completedIds.has(questionId)
    const attemptCount = completed ? Math.max(1, asNumber(attempts[questionId])) : asNumber(attempts[questionId])
    questions[questionId] = {
      attempts: attemptCount,
      completed,
      firstCompletedOn: completed ? fallbackDate : null,
      earnedXp: completed ? (attemptCount === 1 ? 15 : 10) : 0,
      submissionsByDate: attemptCount === 0 ? {} : { [fallbackDate]: attemptCount },
    }
  }
  const legacyChallengeIds = Array.isArray(legacy.completedChallenges)
    ? new Set(legacy.completedChallenges.filter((id): id is string => typeof id === 'string' && knownChapterIds.has(id)))
    : new Set<string>()
  const completedChallenges = chapters.filter((chapter, index) => legacyChallengeIds.has(chapter.id)
    && chapter.questionIds.every((questionId) => questions[questionId]?.completed === true)
    && chapters.slice(0, index).every((previous) => legacyChallengeIds.has(previous.id)))
  const challenges: Record<string, ChallengeProgress> = Object.fromEntries(completedChallenges.map((chapter) => [chapter.id, { completed: true, completedOn: fallbackDate }]))
  const legacyMistakes = Array.isArray(legacy.mistakes) ? legacy.mistakes.filter((id): id is string => typeof id === 'string' && knownQuestionIds.has(id)) : []
  const mistakes: Record<string, MistakeProgress> = Object.fromEntries(legacyMistakes.map((id) => [id, {
    status: 'pending', firstErrorOn: fallbackDate, lastErrorOn: fallbackDate, masteredOn: null,
  }]))
  const xp = Object.values(questions).reduce((total, question) => total + question.earnedXp, 0)
  const lastLearningDate = asDate(legacy.lastLearningDate)
  return {
    ...state,
    xp,
    streak: lastLearningDate === null ? 0 : Math.max(1, asNumber(legacy.streak)),
    lastLearningDate,
    questions,
    challenges,
    mistakes,
    lastRoute: typeof legacy.lastRoute === 'string' ? legacy.lastRoute : null,
  }
}

const repairLegacyVersionOne = (legacy: Record<string, unknown>): ProgressState | null => {
  if (legacy.version !== 1 || !isRecord(legacy.questions) || !isNonNegativeInteger(legacy.xp)) return null
  const entries = Object.entries(legacy.questions)
  if (entries.length === 0 || !entries.every(([, question]) => isRecord(question) && !('earnedXp' in question))) return null

  const completed = entries
    .filter(([, question]) => isRecord(question) && question.completed === true)
    .sort(([leftId], [rightId]) => (questionIndexById.get(leftId) ?? Number.MAX_SAFE_INTEGER) - (questionIndexById.get(rightId) ?? Number.MAX_SAFE_INTEGER))
  const baseXp = completed.length * 10
  const bonusXp = legacy.xp - baseXp
  if (bonusXp < 0 || bonusXp > completed.length * 5 || bonusXp % 5 !== 0) return null

  const guaranteedBonusIds = new Set(completed
    .filter(([, question]) => isRecord(question) && question.attempts === 1)
    .map(([id]) => id))
  const desiredBonusCount = bonusXp / 5
  if (desiredBonusCount < guaranteedBonusIds.size) return null
  let remainingBonuses = desiredBonusCount - guaranteedBonusIds.size
  const bonusIds = new Set(guaranteedBonusIds)
  for (const [id] of completed) {
    if (bonusIds.has(id) || remainingBonuses === 0) continue
    bonusIds.add(id)
    remainingBonuses -= 1
  }
  if (remainingBonuses !== 0) return null

  const questions = Object.fromEntries(entries.map(([id, question]) => {
    if (!isRecord(question)) return [id, question]
    return [id, { ...question, earnedXp: question.completed === true ? (bonusIds.has(id) ? 15 : 10) : 0 }]
  }))
  const repaired: unknown = { ...legacy, questions }
  return isProgressState(repaired) ? repaired : null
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
    const backupWritten = disableOnError(() => adapter.setItem(`${PROGRESS_STORAGE_KEY}-corrupt-${now()}`, raw))
    if (backupWritten) disableOnError(() => adapter.removeItem(PROGRESS_STORAGE_KEY))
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
    if (isRecord(parsed) && parsed.version === 1) {
      const repaired = repairLegacyVersionOne(parsed)
      if (repaired) {
        state = repaired
        if (persistent) disableOnError(() => adapter.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state)))
        return result()
      }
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
