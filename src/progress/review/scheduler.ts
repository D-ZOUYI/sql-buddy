import { course, type CourseChapter, type SqlQuestion } from '../../course'
import { isUnlockedChapter } from '../../course/selectors'
import { addDays, dayDifference, isDate } from '../growth/dates'
import type { ProgressState } from '../types'

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const

export interface ReviewItem {
  readonly chapter: CourseChapter
  readonly question: SqlQuestion
  readonly reason: 'mistake' | 'spaced'
  readonly dueOn: string
  readonly intervalDays: number
  readonly successfulDays: number
  readonly overdueDays: number
}

export interface ReviewPlan {
  readonly due: readonly ReviewItem[]
  readonly upcoming: readonly ReviewItem[]
}

// V0 migrations use this sentinel when no historical date can be proven.
const knownDate = (value: unknown): value is string => isDate(value) && value !== '1970-01-01'

/** Derive recommendations only. Reading a plan never saves progress or rewards. */
export const buildReviewPlan = (state: ProgressState, today: string): ReviewPlan => {
  if (!isDate(today)) throw new Error('invalid-date')
  const rewardedDates = new Map<string, Set<string>>()
  for (const entry of Object.values(state.ledger)) {
    if (!['first', 'review'].includes(entry.kind) || entry.subject?.kind !== 'lesson'
      || !knownDate(entry.date) || entry.date > today) continue
    const dates = rewardedDates.get(entry.subject.id) ?? new Set<string>()
    dates.add(entry.date)
    rewardedDates.set(entry.subject.id, dates)
  }

  const items: ReviewItem[] = []
  for (const chapter of course.chapters) {
    if (!isUnlockedChapter(state, chapter.id)) continue
    for (const question of chapter.questions) {
      const progress = state.questions[question.id]
      const mistake = state.mistakes[question.id]
      if (!progress?.completed && mistake?.status !== 'pending') continue
      const dates = new Set(rewardedDates.get(question.id))
      for (const date of [progress?.firstCompletedOn, mistake?.masteredOn]) {
        if (knownDate(date) && date <= today) dates.add(date)
      }
      const successful = [...dates].filter((date) => !knownDate(mistake?.lastErrorOn) || date > mistake.lastErrorOn).sort()
      const successfulDays = successful.length
      const intervalDays = REVIEW_INTERVALS[Math.min(Math.max(successfulDays - 1, 0), REVIEW_INTERVALS.length - 1)]
      const latest = successful.at(-1)
      const pending = mistake?.status === 'pending'
      // A future-only completion is not evidence for a review on an earlier clock.
      if (!pending && !latest && knownDate(progress?.firstCompletedOn) && progress.firstCompletedOn > today) continue
      const dueOn = pending
        ? knownDate(mistake.lastErrorOn) ? addDays(mistake.lastErrorOn, 1) : today
        : latest ? addDays(latest, intervalDays) : today
      items.push({
        chapter, question, reason: pending ? 'mistake' : 'spaced', dueOn,
        intervalDays: pending ? 1 : intervalDays, successfulDays,
        overdueDays: Math.max(0, dayDifference(today, dueOn)),
      })
    }
  }

  // Stable sorting retains course/teaching order when deadlines are equal.
  return {
    due: items.filter((item) => item.dueOn <= today).sort((left, right) =>
      Number(right.reason === 'mistake') - Number(left.reason === 'mistake') || left.dueOn.localeCompare(right.dueOn)),
    upcoming: items.filter((item) => item.dueOn > today).sort((left, right) => left.dueOn.localeCompare(right.dueOn)),
  }
}
