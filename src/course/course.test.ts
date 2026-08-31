import { describe, expect, it } from 'vitest'
import { course, validateCourse } from './index'
import type { CourseDefinition } from './types'

const cloneCourse = (): CourseDefinition => structuredClone(course)

describe('SQL course configuration', () => {
  it('contains four chapters with three base questions each', () => {
    expect(course.chapters).toHaveLength(4)
    expect(course.chapters.flatMap((chapter) => chapter.questions)).toHaveLength(12)
    expect(course.chapters.every((chapter) => chapter.questions.length === 3)).toBe(true)
    expect(validateCourse(course)).toEqual([])
  })

  it('reports duplicate chapter and question IDs with their identities', () => {
    const duplicateChapter = cloneCourse()
    duplicateChapter.chapters[1].id = duplicateChapter.chapters[0].id

    const duplicateQuestion = cloneCourse()
    duplicateQuestion.chapters[1].questions[0].id = duplicateQuestion.chapters[0].questions[0].id

    expect(validateCourse(duplicateChapter).join('\n')).toContain('filtering')
    expect(validateCourse(duplicateQuestion).join('\n')).toContain('filter-1')
  })

  it('reports duplicate token IDs with the owning question ID', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].tokens[1].id = invalid.chapters[0].questions[0].tokens[0].id

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/duplicate token id/i)
  })

  it('reports questions without distractors or accepted answers', () => {
    const withoutDistractor = cloneCourse()
    withoutDistractor.chapters[0].questions[0].tokens = withoutDistractor.chapters[0].questions[0].tokens.map((token) => ({
      ...token,
      distractor: false,
    }))

    const withoutAnswer = cloneCourse()
    withoutAnswer.chapters[0].questions[1].acceptedAnswers = []

    expect(validateCourse(withoutDistractor).join('\n')).toContain('filter-1')
    expect(validateCourse(withoutDistractor).join('\n')).toMatch(/distractor/i)
    expect(validateCourse(withoutAnswer).join('\n')).toContain('filter-2')
    expect(validateCourse(withoutAnswer).join('\n')).toMatch(/accepted answer/i)
  })

  it('reports unknown accepted tokens with the question ID', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers[0][0].tokenIds.push('not-a-real-token')

    expect(validateCourse(invalid).join('\n')).toContain('filter-1')
    expect(validateCourse(invalid).join('\n')).toContain('not-a-real-token')
  })

  it('reports missing hints and clause explanations with the question ID', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].hints = []
    delete invalid.chapters[0].questions[0].explanations.where

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/hint/i)
    expect(errors).toMatch(/where.*explanation/i)
  })

  it('reports malformed or insecure external practice URLs with the question ID', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].externalPracticeUrl = 'http://example.com/practice'

    expect(validateCourse(invalid).join('\n')).toContain('filter-1')
    expect(validateCourse(invalid).join('\n')).toMatch(/https.*url/i)
  })
})
