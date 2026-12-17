import { course } from './index'
import { isChallengeUnlocked, isChapterUnlocked } from '../progress/rules'
import type { ProgressState } from '../progress/types'

export const chapterById = (chapterId: string) => course.chapters.find((chapter) => chapter.id === chapterId)
export const chapterIndex = (chapterId: string) => course.chapters.findIndex((chapter) => chapter.id === chapterId)
export const questionById = (questionId: string) => course.chapters.flatMap((chapter) => chapter.questions).find((question) => question.id === questionId)
export const isUnlockedChapter = (state: ProgressState, chapterId: string) => isChapterUnlocked(state, chapterIndex(chapterId))
export const isAccessibleQuestion = (state: ProgressState, chapterId: string, questionId: string) => {
  const chapter = chapterById(chapterId)
  return chapter !== undefined && isUnlockedChapter(state, chapterId) && chapter.questions.some((question) => question.id === questionId)
}
export const unlockedChapters = (state: ProgressState) => course.chapters.filter((chapter) => isUnlockedChapter(state, chapter.id))
export const completedQuestionCount = (state: ProgressState, chapterId?: string) => {
  const questions = chapterId ? chapterById(chapterId)?.questions ?? [] : course.chapters.flatMap((chapter) => chapter.questions)
  return questions.filter((question) => state.questions[question.id]?.completed).length
}
export const nextIncompleteQuestion = (state: ProgressState) => unlockedChapters(state)
  .flatMap((chapter) => chapter.questions.map((question) => ({ chapter, question })))
  .find(({ question }) => !state.questions[question.id]?.completed)
export const isChapterChallengeUnlocked = (state: ProgressState, chapterId: string) => isChallengeUnlocked(state, chapterId)
