import { course } from '../../course'
import { isDate } from '../growth/dates'
import { appendEntry, hasEntry, validEntry } from '../growth/ledger'
import { buildReviewPlan } from '../review/scheduler'
import type { ProgressState } from '../types'

export const DAILY_QUEST_GEMS = 5

export interface QuestRecommendation {
  readonly chapterId: string
  readonly questionId: string
  readonly title: string
}

export interface DailyQuestTask {
  readonly id: 'practice' | 'review'
  readonly label: string
  readonly count: number
  readonly target: number
  readonly complete: boolean
  readonly recommended: QuestRecommendation | null
}

export interface DailyQuestPlan {
  readonly date: string
  readonly reviewMode: 'review' | 'new'
  readonly tasks: readonly DailyQuestTask[]
  readonly correctQuestionIds: readonly string[]
  readonly ready: boolean
  readonly claimed: boolean
  readonly rewardGems: number
}

export interface DailyQuestClaimResult {
  readonly state: ProgressState
  readonly reason: 'claimed' | 'already-claimed' | 'not-ready' | 'clock-backward' | 'invalid-date'
  readonly gems: number
}

const lessons = course.chapters.flatMap((chapter, index) => chapter.questions.map((question) => ({ chapter, question, index })))

const availableOn = (state: ProgressState, index: number, date: string, dayStart = false): boolean =>
  course.chapters.slice(0, index).every((chapter) => {
    const completion = state.challenges[chapter.id]
    return completion?.completed && (dayStart ? completion.completedOn < date : completion.completedOn <= date)
  })

const factsOn = (state: ProgressState, date: string) => {
  const available = lessons.filter(({ index }) => availableOn(state, index, date))
  // Immutable first dates make assignment stable even after today's mastery or unlock.
  const reviewIds = new Set(available.filter(({ index, question }) => {
    if (!availableOn(state, index, date, true)) return false
    const progress = state.questions[question.id]
    const mistake = state.mistakes[question.id]
    return (progress?.completed && progress.firstCompletedOn !== null && progress.firstCompletedOn < date)
      || (mistake !== undefined && mistake.firstErrorOn < date)
  }).map(({ question }) => question.id))
  const successful = new Set(Object.values(state.ledger).filter((entry) => {
    if (entry.date !== date || (entry.kind !== 'first' && entry.kind !== 'review')
      || entry.subject?.kind !== 'lesson' || !validEntry(entry)) return false
    const progress = state.questions[entry.subject.id]
    return progress?.completed && progress.firstCompletedOn !== null
      && (entry.kind === 'first' ? progress.firstCompletedOn === date : progress.firstCompletedOn < date)
  }).map((entry) => entry.subject!.id))
  const correctIds = available.filter(({ question }) => successful.has(question.id)).map(({ question }) => question.id)
  const reviewMode: DailyQuestPlan['reviewMode'] = reviewIds.size > 0 ? 'review' : 'new'
  const secondIds = correctIds.filter((id) => reviewMode === 'review' ? reviewIds.has(id) : state.questions[id].firstCompletedOn === date)
  return { available, correctIds, reviewIds, reviewMode, ready: correctIds.length >= 2 && secondIds.length >= 1, secondCount: Math.min(1, secondIds.length) }
}

const recommend = (item: typeof lessons[number] | undefined): QuestRecommendation | null => item ? {
  chapterId: item.chapter.id, questionId: item.question.id, title: item.question.title,
} : null

/** Derive tasks without saving counters, awarding gems or modifying review state. */
export const buildDailyQuests = (state: ProgressState, today: string): DailyQuestPlan => {
  if (!isDate(today)) throw new Error('invalid-date')
  const facts = factsOn(state, today)
  const remaining = facts.available.filter(({ question }) => !facts.correctIds.includes(question.id))
  const newQuestion = remaining.find(({ question }) => !state.questions[question.id]?.completed)
  const practice = newQuestion ?? remaining.find(({ question }) => facts.reviewIds.has(question.id))
  const reviewPool = remaining.filter(({ question }) => facts.reviewIds.has(question.id))
  const dueIds = buildReviewPlan(state, today).due.map(({ question }) => question.id)
  const review = dueIds.map((id) => reviewPool.find(({ question }) => question.id === id)).find((item) => item !== undefined) ?? reviewPool[0]
  return {
    date: today, reviewMode: facts.reviewMode, correctQuestionIds: facts.correctIds,
    ready: facts.ready, claimed: hasEntry(state, `quest:${today}`), rewardGems: DAILY_QUEST_GEMS,
    tasks: [
      { id: 'practice', label: '正确完成 2 道不同题', count: Math.min(2, facts.correctIds.length), target: 2,
        complete: facts.correctIds.length >= 2, recommended: facts.correctIds.length >= 2 ? null : recommend(practice) },
      { id: 'review', label: facts.reviewMode === 'review' ? '复习 1 道已学题或错题' : '完成 1 道新题',
        count: facts.secondCount, target: 1, complete: facts.secondCount >= 1,
        recommended: facts.secondCount >= 1 ? null : recommend(facts.reviewMode === 'review' ? review : newQuestion) },
    ],
  }
}

/** Called inside the existing serialized progress transaction, never from a render. */
export const claimDailyQuests = (state: ProgressState, today: string): DailyQuestClaimResult => {
  if (!isDate(today)) return { state, reason: 'invalid-date', gems: 0 }
  if (today < state.lastObservedDate) return { state, reason: 'clock-backward', gems: 0 }
  if (hasEntry(state, `quest:${today}`)) return { state, reason: 'already-claimed', gems: 0 }
  if (!factsOn(state, today).ready) return { state, reason: 'not-ready', gems: 0 }
  const growth = appendEntry(state, { key: `quest:${today}`, kind: 'quest', date: today, xp: 0, gems: DAILY_QUEST_GEMS, freezes: 0 })
  return { state: { ...state, ...growth }, reason: 'claimed', gems: DAILY_QUEST_GEMS }
}

/** Shared client/server validation: a balanced snapshot is not proof of task completion. */
export const validDailyQuestClaims = (state: ProgressState): boolean => Object.values(state.ledger)
  .filter((entry) => entry.kind === 'quest')
  .every((entry) => validEntry(entry) && entry.date <= state.lastObservedDate && factsOn(state, entry.date).ready)
