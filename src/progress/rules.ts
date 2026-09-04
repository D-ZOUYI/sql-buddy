import { course } from '../course'
import { dayDifference, isDate } from './growth/dates'
import { createGrowthState } from './growth/initial'
import { completeLearning } from './growth/rewards'
import { settleStreak } from './growth/streak'
import type { GrowthState } from './growth/types'
import type { ChallengeProgress, LocalDate, MistakeProgress, ProgressActionResult, ProgressState, QuestionProgress, SubmissionEvent } from './types'

const INITIAL_QUESTION: QuestionProgress = {
  attempts: 0, completed: false, firstCompletedOn: null, earnedXp: 0, submissionsByDate: {},
}

const courseChapters = course.chapters.map((chapter) => ({
  id: chapter.id,
  questionIds: chapter.questions.map((question) => question.id),
}))
const knownQuestionIds = new Set(courseChapters.flatMap((chapter) => chapter.questionIds))

export const isValidLocalDate = isDate

const pendingMistake = (previous: MistakeProgress | undefined, localDate: LocalDate): MistakeProgress => {
  if (previous) {
    if (dayDifference(localDate, previous.lastErrorOn) < 0) return previous
    if (previous.masteredOn && dayDifference(localDate, previous.masteredOn) <= 0) return previous
  }
  return {
    status: 'pending',
    firstErrorOn: previous?.firstErrorOn ?? localDate,
    lastErrorOn: localDate,
    masteredOn: null,
  }
}

const mergeGrowth = (state: ProgressState, growth: GrowthState): ProgressState => ({ ...state, ...growth })

const updateQuestionAndMistake = (state: ProgressState, previous: QuestionProgress, event: SubmissionEvent): ProgressState => {
  const previousOnDate = previous.submissionsByDate[event.localDate] ?? 0
  const completedNow = event.correct && !previous.completed
  const earnedXp: 0 | 10 | 15 = completedNow ? (previous.attempts === 0 ? 15 : 10) : previous.earnedXp
  const question: QuestionProgress = {
    attempts: previous.attempts + 1,
    completed: previous.completed || event.correct,
    firstCompletedOn: completedNow ? event.localDate : previous.firstCompletedOn,
    earnedXp,
    submissionsByDate: { ...previous.submissionsByDate, [event.localDate]: previousOnDate + 1 },
  }
  let mistakes = state.mistakes
  const previousMistake = state.mistakes[event.questionId]
  if (!event.correct) {
    mistakes = { ...state.mistakes, [event.questionId]: pendingMistake(previousMistake, event.localDate) }
  } else if (previousMistake?.status === 'pending'
    && dayDifference(event.localDate, previousMistake.lastErrorOn) > 0
    && previousOnDate === 0) {
    mistakes = { ...state.mistakes, [event.questionId]: { ...previousMistake, status: 'mastered', masteredOn: event.localDate } }
  }
  return { ...state, questions: { ...state.questions, [event.questionId]: question }, mistakes }
}

export const createInitialProgress = (today: LocalDate = '1970-01-01'): ProgressState => ({
  version: 2,
  revision: 0,
  questions: {},
  challenges: {},
  mistakes: {},
  lastRoute: null,
  ...createGrowthState(today),
})

export const submitProgress = (state: ProgressState, event: SubmissionEvent): ProgressActionResult => {
  if (!knownQuestionIds.has(event.questionId) || !isDate(event.localDate)) {
    return { accepted: false, state, reason: 'invalid-action' }
  }
  try {
    const settled = mergeGrowth(state, settleStreak(state, event.localDate))
    const previous = settled.questions[event.questionId] ?? INITIAL_QUESTION
    const base = updateQuestionAndMistake(settled, previous, event)
    if (!event.correct) return { accepted: true, state: base, receipt: null }
    const result = completeLearning(base, {
      subject: { kind: 'lesson', id: event.questionId },
      date: event.localDate,
      firstCompletedOn: previous.firstCompletedOn,
      firstTry: previous.attempts === 0,
    })
    return { accepted: true, state: mergeGrowth(base, result.state), receipt: result.receipt }
  } catch (error) {
    if (error instanceof Error && error.message === 'clock-backward') {
      return { accepted: false, state, reason: 'clock-backward' }
    }
    throw error
  }
}

export const recordSubmission = (state: ProgressState, event: SubmissionEvent): ProgressState => submitProgress(state, event).state

export const recordHint = (state: ProgressState, questionId: string, localDate: LocalDate): ProgressState => {
  if (!knownQuestionIds.has(questionId) || !isDate(localDate)) return state
  try {
    const settled = mergeGrowth(state, settleStreak(state, localDate))
    return { ...settled, mistakes: { ...settled.mistakes, [questionId]: pendingMistake(settled.mistakes[questionId], localDate) } }
  } catch (error) {
    if (error instanceof Error && error.message === 'clock-backward') return state
    throw error
  }
}

export const isChapterUnlocked = (state: ProgressState, chapterIndex: number): boolean => {
  if (!Number.isInteger(chapterIndex) || chapterIndex < 0 || chapterIndex >= courseChapters.length) return false
  if (chapterIndex === 0) return true
  return state.challenges[courseChapters[chapterIndex - 1].id]?.completed === true
}

export const isChallengeUnlocked = (state: ProgressState, chapterId: string): boolean => {
  const chapterIndex = courseChapters.findIndex((chapter) => chapter.id === chapterId)
  if (chapterIndex === -1 || !isChapterUnlocked(state, chapterIndex)) return false
  return courseChapters[chapterIndex].questionIds.every((questionId) => state.questions[questionId]?.completed === true)
}

export const finishChallenge = (state: ProgressState, chapterId: string, localDate: LocalDate): ProgressActionResult => {
  if (!isDate(localDate) || !isChallengeUnlocked(state, chapterId)) {
    return { accepted: false, state, reason: 'invalid-action' }
  }
  try {
    const previous = state.challenges[chapterId]
    const challenge: ChallengeProgress = previous ?? { completed: true, completedOn: localDate }
    const base: ProgressState = { ...state, challenges: { ...state.challenges, [chapterId]: challenge } }
    const result = completeLearning(base, {
      subject: { kind: 'challenge', id: chapterId },
      date: localDate,
      firstCompletedOn: previous?.completedOn ?? null,
      firstTry: false,
    })
    return { accepted: true, state: mergeGrowth(base, result.state), receipt: result.receipt }
  } catch (error) {
    if (error instanceof Error && error.message === 'clock-backward') {
      return { accepted: false, state, reason: 'clock-backward' }
    }
    throw error
  }
}

export const completeChallenge = (state: ProgressState, chapterId: string, localDate: LocalDate): ProgressState =>
  finishChallenge(state, chapterId, localDate).state
