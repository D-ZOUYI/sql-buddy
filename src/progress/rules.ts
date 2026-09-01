import { course } from '../course'
import type { ChallengeProgress, LocalDate, MistakeProgress, ProgressState, QuestionProgress, SubmissionEvent } from './types'

const INITIAL_QUESTION: QuestionProgress = {
  attempts: 0,
  completed: false,
  firstCompletedOn: null,
  earnedXp: 0,
  submissionsByDate: {},
}

const courseChapters = course.chapters.map((chapter) => ({
  id: chapter.id,
  questionIds: chapter.questions.map((question) => question.id),
}))
const knownQuestionIds = new Set(courseChapters.flatMap((chapter) => chapter.questionIds))

const dateParts = (value: LocalDate): [number, number, number] | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return null
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const monthDays = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day <= monthDays[month - 1] ? [year, month, day] : null
}

export const isValidLocalDate = (value: LocalDate): boolean => dateParts(value) !== null

// Howard Hinnant's civil-day calculation avoids consulting the machine clock/time zone.
const dayNumber = (value: LocalDate): number | null => {
  const parts = dateParts(value)
  if (!parts) return null
  let [year, month, day] = parts
  year -= month <= 2 ? 1 : 0
  const era = Math.floor(year >= 0 ? year / 400 : (year - 399) / 400)
  const yoe = year - era * 400
  const adjustedMonth = month + (month > 2 ? -3 : 9)
  const doy = Math.floor((153 * adjustedMonth + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe
}

const compareDates = (left: LocalDate, right: LocalDate): number => {
  const leftDay = dayNumber(left)
  const rightDay = dayNumber(right)
  if (leftDay === null || rightDay === null) return 0
  return leftDay - rightDay
}

const updateStreak = (state: ProgressState, localDate: LocalDate): Pick<ProgressState, 'streak' | 'lastLearningDate'> => {
  if (state.lastLearningDate === localDate) return { streak: state.streak, lastLearningDate: state.lastLearningDate }
  if (state.lastLearningDate === null) return { streak: 1, lastLearningDate: localDate }
  const difference = compareDates(localDate, state.lastLearningDate)
  if (difference <= 0) return { streak: state.streak, lastLearningDate: state.lastLearningDate }
  return { streak: difference === 1 ? state.streak + 1 : 1, lastLearningDate: localDate }
}

const pendingMistake = (previous: MistakeProgress | undefined, localDate: LocalDate): MistakeProgress => {
  if (previous) {
    if (compareDates(localDate, previous.lastErrorOn) < 0) return previous
    if (previous.masteredOn && compareDates(localDate, previous.masteredOn) <= 0) return previous
  }
  return {
    status: 'pending',
    firstErrorOn: previous?.firstErrorOn ?? localDate,
    lastErrorOn: localDate,
    masteredOn: null,
  }
}

export const createInitialProgress = (): ProgressState => ({
  version: 1,
  xp: 0,
  streak: 0,
  lastLearningDate: null,
  questions: {},
  challenges: {},
  mistakes: {},
  lastRoute: null,
})

export const recordSubmission = (state: ProgressState, event: SubmissionEvent): ProgressState => {
  if (!knownQuestionIds.has(event.questionId) || !isValidLocalDate(event.localDate)) return state

  const previousQuestion = state.questions[event.questionId] ?? INITIAL_QUESTION
  const previousOnDate = previousQuestion.submissionsByDate[event.localDate] ?? 0
  const completedNow = event.correct && !previousQuestion.completed
  const gainedXp: 0 | 10 | 15 = completedNow ? (previousQuestion.attempts === 0 ? 15 : 10) : 0
  const question: QuestionProgress = {
    attempts: previousQuestion.attempts + 1,
    completed: previousQuestion.completed || event.correct,
    firstCompletedOn: completedNow ? event.localDate : previousQuestion.firstCompletedOn,
    earnedXp: completedNow ? gainedXp : previousQuestion.earnedXp,
    submissionsByDate: { ...previousQuestion.submissionsByDate, [event.localDate]: previousOnDate + 1 },
  }
  let mistakes = state.mistakes
  const previousMistake = state.mistakes[event.questionId]
  if (!event.correct) {
    mistakes = { ...state.mistakes, [event.questionId]: pendingMistake(previousMistake, event.localDate) }
  } else if (previousMistake?.status === 'pending' && compareDates(event.localDate, previousMistake.lastErrorOn) > 0 && previousOnDate === 0) {
    mistakes = {
      ...state.mistakes,
      [event.questionId]: { ...previousMistake, status: 'mastered', masteredOn: event.localDate },
    }
  }
  const streak = event.correct ? updateStreak(state, event.localDate) : { streak: state.streak, lastLearningDate: state.lastLearningDate }
  return {
    ...state,
    ...streak,
    xp: state.xp + gainedXp,
    questions: { ...state.questions, [event.questionId]: question },
    mistakes,
  }
}

export const recordHint = (state: ProgressState, questionId: string, localDate: LocalDate): ProgressState => {
  if (!knownQuestionIds.has(questionId) || !isValidLocalDate(localDate)) return state
  return { ...state, mistakes: { ...state.mistakes, [questionId]: pendingMistake(state.mistakes[questionId], localDate) } }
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

export const completeChallenge = (state: ProgressState, chapterId: string, localDate: LocalDate): ProgressState => {
  if (!isValidLocalDate(localDate) || !isChallengeUnlocked(state, chapterId) || state.challenges[chapterId]?.completed) return state
  const challenge: ChallengeProgress = { completed: true, completedOn: localDate }
  return {
    ...state,
    ...updateStreak(state, localDate),
    challenges: { ...state.challenges, [chapterId]: challenge },
  }
}
