import type { CourseChapter, QuestionDifficulty, SqlQuestion } from './types'

export const DIFFICULTY_LEVELS: readonly QuestionDifficulty[] = ['intro', 'easy', 'medium', 'hard', 'expert']
export const DIFFICULTY_LABELS: Readonly<Record<QuestionDifficulty, string>> = {
  intro: '入门', easy: '简单', medium: '中等', hard: '较难', expert: '困难',
}

export const isQuestionDifficulty = (value: unknown): value is QuestionDifficulty =>
  DIFFICULTY_LEVELS.some((level) => level === value)

export const difficultyRank = (difficulty: QuestionDifficulty): number => DIFFICULTY_LEVELS.indexOf(difficulty)

export const canViewReferenceAnswer = (question: SqlQuestion): boolean => difficultyRank(question.difficulty) >= difficultyRank('medium')

/** Stable ordering preserves prerequisite order among equally rated exercises. */
export const orderChapterByDifficulty = (chapter: CourseChapter): CourseChapter => ({
  ...chapter,
  questions: [...chapter.questions].sort((left, right) => difficultyRank(left.difficulty) - difficultyRank(right.difficulty)),
})
