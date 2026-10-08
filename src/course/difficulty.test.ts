import { describe, expect, it } from 'vitest'
import { deriveChapterChallenge } from '../exercise/challenge'
import { course, validateCourse, type CourseDefinition } from './index'

const grades = ['intro', 'easy', 'medium', 'hard', 'expert']

describe('lesson difficulty progression', () => {
  it('assigns one of five explicit levels to all thirty-six lessons', () => {
    const questions = course.chapters.flatMap((chapter) => chapter.questions)
    expect(questions).toHaveLength(36)
    for (const question of questions) expect(grades, question.id).toContain(question.difficulty)
  })

  it('orders every chapter from easier to harder without replacing lesson or challenge identities', () => {
    const prefixes = ['filter', 'group', 'join', 'subquery', 'filter', 'group', 'join', 'subquery']
    for (const [index, chapter] of course.chapters.entries()) {
      const start = index < 4 ? 1 : 4
      const count = index < 4 ? 3 : 6
      expect(chapter.questions.map((question) => question.id).sort()).toEqual(
        Array.from({ length: count }, (_, offset) => `${prefixes[index]}-${start + offset}`).sort(),
      )
      const ranks = chapter.questions.map((question) => grades.indexOf(question.difficulty))
      expect(ranks.every((rank) => rank >= 0), chapter.id).toBe(true)
      expect(ranks, chapter.id).toEqual([...ranks].sort((left, right) => left - right))
      expect(deriveChapterChallenge(chapter).baseQuestion?.id).toBe(`${prefixes[index]}-${start + count - 1}`)
    }
    expect(course.chapters[3].questions.map((question) => question.id)).toEqual(['subquery-2', 'subquery-1', 'subquery-3'])
    expect(course.chapters[6].questions.map((question) => question.id)).toEqual(['join-4', 'join-5', 'join-7', 'join-6', 'join-8', 'join-9'])
  })

  it('rejects missing or unknown difficulty metadata and descending chapter order', () => {
    const missing = structuredClone(course) as CourseDefinition
    delete (missing.chapters[0].questions[0] as Partial<typeof missing.chapters[0]['questions'][0]>).difficulty
    expect(validateCourse(missing).join('\n')).toMatch(/difficulty.*filter-1/i)
    const unknown = structuredClone(course) as CourseDefinition
    Object.assign(unknown.chapters[0].questions[0], { difficulty: 'unknown' })
    expect(validateCourse(unknown).join('\n')).toMatch(/difficulty.*filter-1/i)
    const descending = structuredClone(course) as CourseDefinition
    descending.chapters[0].questions.reverse()
    expect(validateCourse(descending).join('\n')).toMatch(/difficulty order.*filtering/i)
  })
})
