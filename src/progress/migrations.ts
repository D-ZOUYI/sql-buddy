import { course } from '../course'
import { addDays, isDate } from './growth/dates'
import { createGrowthState } from './growth/initial'
import { assertBalances } from './growth/ledger'
import { validDailyQuestClaims } from './quests/daily-quests'
import type { ActivityDay, GrowthState, LedgerEntry } from './growth/types'
import type { ChallengeProgress, LegacyProgressStateV1, MistakeProgress, ProgressState, QuestionProgress } from './types'

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const uint = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const positive = (value: unknown): value is number => uint(value) && value > 0
const dateOrNull = (value: unknown): value is string | null => value === null || isDate(value)

const chapters = course.chapters.map((chapter) => ({ id: chapter.id, questionIds: chapter.questions.map((question) => question.id) }))
const questionIds = new Set(chapters.flatMap((chapter) => chapter.questionIds))
const chapterIds = new Set(chapters.map((chapter) => chapter.id))
const chapterIndex = new Map(chapters.map((chapter, index) => [chapter.id, index]))
const questionIndex = new Map(course.chapters.flatMap((chapter) => chapter.questions).map((question, index) => [question.id, index]))

const validQuestion = (value: unknown): value is QuestionProgress => record(value)
  && uint(value.attempts)
  && typeof value.completed === 'boolean'
  && dateOrNull(value.firstCompletedOn)
  && (value.earnedXp === 0 || value.earnedXp === 10 || value.earnedXp === 15)
  && record(value.submissionsByDate)
  && Object.entries(value.submissionsByDate).every(([date, count]) => isDate(date) && positive(count))
  && value.attempts === Object.values(value.submissionsByDate).reduce<number>((total, count) => total + (typeof count === 'number' ? count : 0), 0)
  && (value.completed
    ? value.attempts >= 1 && value.earnedXp >= 10 && isDate(value.firstCompletedOn)
      && value.submissionsByDate[value.firstCompletedOn] !== undefined
    : value.earnedXp === 0 && value.firstCompletedOn === null)

const validChallenge = (value: unknown): value is ChallengeProgress => record(value)
  && value.completed === true && isDate(value.completedOn)

const validMistake = (value: unknown): value is MistakeProgress => record(value)
  && (value.status === 'pending' || value.status === 'mastered')
  && isDate(value.firstErrorOn) && isDate(value.lastErrorOn) && value.firstErrorOn <= value.lastErrorOn
  && (value.status === 'pending'
    ? value.masteredOn === null
    : isDate(value.masteredOn) && value.masteredOn > value.lastErrorOn)

const validLearningRecords = (value: Record<string, unknown>): boolean => {
  if (!record(value.questions) || !record(value.challenges) || !record(value.mistakes)) return false
  if (!Object.entries(value.questions).every(([id, item]) => questionIds.has(id) && validQuestion(item))) return false
  if (!Object.entries(value.mistakes).every(([id, item]) => questionIds.has(id) && validMistake(item))) return false
  const questions = value.questions as Record<string, QuestionProgress>
  const challenges = value.challenges as Record<string, ChallengeProgress>
  return Object.entries(challenges).every(([id, item]) => {
    const index = chapterIndex.get(id)
    return chapterIds.has(id) && index !== undefined && validChallenge(item)
      && chapters[index].questionIds.every((questionId) => questions[questionId]?.completed)
      && chapters.slice(0, index).every((chapter) => challenges[chapter.id]?.completed)
  })
}

export const isLegacyProgressStateV1 = (value: unknown): value is LegacyProgressStateV1 => {
  if (!record(value) || value.version !== 1 || !uint(value.xp) || value.xp % 5 !== 0
    || !uint(value.streak) || !dateOrNull(value.lastLearningDate)
    || (value.lastRoute !== null && typeof value.lastRoute !== 'string') || !validLearningRecords(value)) return false
  if ((value.lastLearningDate === null) !== (value.streak === 0)) return false
  const earned = Object.values(value.questions as Record<string, QuestionProgress>).reduce((sum, item) => sum + item.earnedXp, 0)
  return earned === value.xp
}

const validGrowthShape = (value: Record<string, unknown>): value is Record<string, unknown> & GrowthState => {
  if (![value.legacyXp, value.xp, value.gems, value.freezes, value.streak].every(uint)
    || !record(value.ledger) || !record(value.activity)
    || !isDate(value.activatedOn) || !isDate(value.lastObservedDate) || !isDate(value.settledThrough)
    || !dateOrNull(value.lastLearningDate)
    || (value.cycleId !== null && typeof value.cycleId !== 'string')) return false
  const activatedOn = value.activatedOn as string
  const lastObservedDate = value.lastObservedDate as string
  const settledThrough = value.settledThrough as string
  if (activatedOn > lastObservedDate || settledThrough > addDays(lastObservedDate, -1)) return false
  if (value.streak === 0 ? value.cycleId !== null : value.cycleId === null || value.lastLearningDate === null) return false
  if (!Object.entries(value.activity).every(([date, item]) => isDate(date) && record(item)
    && (item.kind === 'learned' || item.kind === 'frozen') && (item.source === 'legacy' || item.source === 'v2')
    && date <= lastObservedDate)) return false
  try { assertBalances(value as unknown as GrowthState) } catch { return false }
  const ledger = value.ledger as Record<string, LedgerEntry>
  return Object.entries(value.activity as Record<string, ActivityDay>)
    .every(([date, item]) => item.kind !== 'frozen' || ledger[`freeze:${date}`]?.kind === 'freeze')
}

export const isProgressStateV2 = (value: unknown): value is ProgressState => record(value)
  && value.version === 2 && uint(value.revision)
  && (value.lastRoute === null || typeof value.lastRoute === 'string')
  && validLearningRecords(value) && validGrowthShape(value)
  && validDailyQuestClaims(value as unknown as ProgressState)

const repairUnscoredV1 = (legacy: Record<string, unknown>): LegacyProgressStateV1 | null => {
  if (legacy.version !== 1 || !record(legacy.questions) || !uint(legacy.xp)) return null
  const entries = Object.entries(legacy.questions)
  if (entries.length === 0 || !entries.every(([, item]) => record(item) && !('earnedXp' in item))) return null
  const completed = entries.filter(([, item]) => record(item) && item.completed === true)
    .sort(([a], [b]) => (questionIndex.get(a) ?? Number.MAX_SAFE_INTEGER) - (questionIndex.get(b) ?? Number.MAX_SAFE_INTEGER))
  const bonusCount = (legacy.xp - completed.length * 10) / 5
  const guaranteed = new Set(completed.filter(([, item]) => record(item) && item.attempts === 1).map(([id]) => id))
  if (!Number.isInteger(bonusCount) || bonusCount < guaranteed.size || bonusCount > completed.length) return null
  let remaining = bonusCount - guaranteed.size
  const bonus = new Set(guaranteed)
  for (const [id] of completed) if (!bonus.has(id) && remaining > 0) { bonus.add(id); remaining -= 1 }
  const questions = Object.fromEntries(entries.map(([id, item]) => [id, record(item)
    ? { ...item, earnedXp: item.completed === true ? (bonus.has(id) ? 15 : 10) : 0 }
    : item]))
  const repaired: unknown = { ...legacy, questions }
  return isLegacyProgressStateV1(repaired) ? repaired : null
}

const fromV0 = (legacy: Record<string, unknown>): LegacyProgressStateV1 => {
  const asNumber = (value: unknown) => uint(value) ? value : 0
  const lastLearningDate = isDate(legacy.lastLearningDate) ? legacy.lastLearningDate : null
  const fallback = lastLearningDate ?? '1970-01-01'
  const attempts = record(legacy.questionAttempts) ? legacy.questionAttempts : {}
  const complete = new Set(Array.isArray(legacy.completedQuestions)
    ? legacy.completedQuestions.filter((id): id is string => typeof id === 'string' && questionIds.has(id)) : [])
  const ids = new Set([...Object.keys(attempts).filter((id) => questionIds.has(id)), ...complete])
  const questions: Record<string, QuestionProgress> = {}
  for (const id of ids) {
    const completed = complete.has(id)
    const count = completed ? Math.max(1, asNumber(attempts[id])) : asNumber(attempts[id])
    questions[id] = {
      attempts: count, completed, firstCompletedOn: completed ? fallback : null,
      earnedXp: completed ? (count === 1 ? 15 : 10) : 0,
      submissionsByDate: count ? { [fallback]: count } : {},
    }
  }
  const requested = new Set(Array.isArray(legacy.completedChallenges)
    ? legacy.completedChallenges.filter((id): id is string => typeof id === 'string' && chapterIds.has(id)) : [])
  const challenges: Record<string, ChallengeProgress> = {}
  chapters.forEach((chapter, index) => {
    if (requested.has(chapter.id) && chapter.questionIds.every((id) => questions[id]?.completed)
      && chapters.slice(0, index).every((item) => requested.has(item.id))) {
      challenges[chapter.id] = { completed: true, completedOn: fallback }
    }
  })
  const mistakes: Record<string, MistakeProgress> = Object.fromEntries(
    (Array.isArray(legacy.mistakes) ? legacy.mistakes : [])
      .filter((id): id is string => typeof id === 'string' && questionIds.has(id))
      .map((id) => [id, { status: 'pending', firstErrorOn: fallback, lastErrorOn: fallback, masteredOn: null }]),
  )
  return {
    version: 1,
    xp: Object.values(questions).reduce((sum, item) => sum + item.earnedXp, 0),
    streak: lastLearningDate ? Math.max(1, asNumber(legacy.streak)) : 0,
    lastLearningDate, questions, challenges, mistakes,
    lastRoute: typeof legacy.lastRoute === 'string' ? legacy.lastRoute : null,
  }
}

const toV2 = (legacy: LegacyProgressStateV1, today: string, placeholderDates: boolean): ProgressState => {
  const proven = new Set<string>()
  Object.values(legacy.questions).forEach((item) => {
    if (item.firstCompletedOn && !(placeholderDates && item.firstCompletedOn === '1970-01-01')) proven.add(item.firstCompletedOn)
  })
  Object.values(legacy.challenges).forEach((item) => {
    if (!(placeholderDates && item.completedOn === '1970-01-01')) proven.add(item.completedOn)
  })
  if (legacy.lastLearningDate) proven.add(legacy.lastLearningDate)
  const effectiveToday = legacy.lastLearningDate && legacy.lastLearningDate > today ? legacy.lastLearningDate : today
  const growth = createGrowthState(effectiveToday, {
    xp: legacy.xp, streak: legacy.streak, lastLearningDate: legacy.lastLearningDate,
    provenLearnedDates: [...proven],
  })
  return { ...legacy, ...growth, version: 2, revision: 0 }
}

export interface MigrationResult { readonly state: ProgressState; readonly migrated: boolean }

export const migrateProgress = (value: unknown, today: string): MigrationResult | null => {
  if (!isDate(today)) return null
  if (isProgressStateV2(value)) return { state: value, migrated: false }
  if (!record(value)) return null
  const legacy = isLegacyProgressStateV1(value) ? value : repairUnscoredV1(value)
  if (legacy) return { state: toV2(legacy, today, false), migrated: true }
  if (value.version === 0) return { state: toV2(fromV0(value), today, true), migrated: true }
  return null
}
