import { parseHashRoute } from '../../app/hash-route'
import { course } from '../../course'

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
)

const hasAttemptedOrCompletedQuestion = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  try {
    return Object.values(value).some((question) => isRecord(question)
      && (question.completed === true
        || (typeof question.attempts === 'number' && Number.isFinite(question.attempts) && question.attempts > 0)))
  } catch {
    return false
  }
}

const hasCompletedChallenge = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  try { return Object.values(value).some((challenge) => isRecord(challenge) && challenge.completed === true) } catch { return false }
}

const hasMistakeEntry = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  try { return Object.keys(value).length > 0 } catch { return false }
}

const hasActivityDate = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  try {
    return Object.entries(value).some(([date, activity]) => date.length > 0
      && isRecord(activity)
      && (activity.kind === 'learned' || activity.kind === 'frozen'))
  } catch {
    return false
  }
}

const isKnownLearningRoute = (value: unknown): boolean => {
  if (typeof value !== 'string') return false
  const route = parseHashRoute(value)
  if (route === null || route.kind === 'auth' || route.kind === 'admin' || route.kind === 'learn') return false
  if (route.kind === 'practice' || route.kind === 'mistakes' || route.kind === 'stats') return true
  const chapter = course.chapters.find((item) => item.id === route.chapterId)
  if (!chapter) return false
  if (route.kind === 'challenge') return true
  return chapter.questions.some((question) => question.id === route.questionId)
}

/**
 * Whether a local snapshot contains learning a user would reasonably expect
 * to choose during first-login import. The welcome freeze and welcome ledger
 * entry intentionally do not count.
 */
export const hasMeaningfulLocalProgress = (value: unknown): boolean => {
  if (!isRecord(value)) return false
  try {
    if (hasAttemptedOrCompletedQuestion(value.questions)) return true
    if (hasCompletedChallenge(value.challenges)) return true
    if (hasMistakeEntry(value.mistakes)) return true
    if (typeof value.xp === 'number' && value.xp > 0) return true
    if (typeof value.legacyXp === 'number' && value.legacyXp > 0) return true
    if (typeof value.gems === 'number' && value.gems > 0) return true
    if (hasActivityDate(value.activity)) return true
    if (typeof value.lastLearningDate === 'string' && value.lastLearningDate.length > 0) return true
    return isKnownLearningRoute(value.lastRoute)
  } catch {
    return false
  }
}

export default hasMeaningfulLocalProgress
