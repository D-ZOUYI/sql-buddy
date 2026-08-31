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

  it('reports malformed external practice URLs with the question ID', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].externalPracticeUrl = 'not a url'

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/https.*url/i)
  })

  it('fills every semantic slot used by production accepted answers with a compatible token', () => {
    for (const chapter of course.chapters) {
      for (const question of chapter.questions) {
        const tokensById = new Map(question.tokens.map((token) => [token.id, token]))
        for (const answer of question.acceptedAnswers) {
          for (const clause of answer) {
            for (let index = 0; index < clause.tokenIds.length; index += 1) {
              const semantic = tokensById.get(clause.tokenIds[index])
              if (semantic?.kind !== 'semantic' || !semantic.slots?.length) continue

              const filledSlotIds = clause.tokenIds.slice(index + 1, index + 1 + semantic.slots.length)
              expect(filledSlotIds, `${question.id}: ${semantic.id} needs every slot filled`).toHaveLength(semantic.slots.length)
              filledSlotIds.forEach((slotTokenId, slotIndex) => {
                const slotToken = tokensById.get(slotTokenId)
                expect(slotToken, `${question.id}: ${slotTokenId} must exist`).toBeDefined()
                expect(semantic.slots?.[slotIndex].accepts).toContain(slotToken?.kind)
              })
            }
          }
        }
      }
    }
  })

  it('reports omitted and incompatible semantic slot values with the question ID', () => {
    const omittedSlot = cloneCourse()
    omittedSlot.chapters[1].questions[0].acceptedAnswers[0][0].tokenIds = ['select-keyword', 'department-id', 'count-slot']

    const incompatibleSlot = cloneCourse()
    incompatibleSlot.chapters[1].questions[0].acceptedAnswers[0][0].tokenIds = ['select-keyword', 'department-id', 'count-slot', 'select-keyword']

    const omittedErrors = validateCourse(omittedSlot).join('\n')
    const incompatibleErrors = validateCourse(incompatibleSlot).join('\n')
    expect(omittedErrors).toContain('group-1')
    expect(omittedErrors).toMatch(/slot/i)
    expect(incompatibleErrors).toContain('group-1')
    expect(incompatibleErrors).toMatch(/incompatible.*slot/i)
  })
})
