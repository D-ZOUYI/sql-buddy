import { describe, expect, it } from 'vitest'
import { course, validateCourse } from './index'
import type { CourseDefinition } from './types'

const cloneCourse = (): CourseDefinition => structuredClone(course)

describe('SQL course configuration', () => {
  it('publishes fifty-four lessons across eleven chapters', () => {
    expect(course.chapters).toHaveLength(11)
    expect(course.chapters.flatMap((chapter) => chapter.questions)).toHaveLength(54)
    expect(course.chapters.slice(0, 4).every((chapter) => chapter.questions.length === 3)).toBe(true)
    expect(course.chapters.slice(4).every((chapter) => chapter.questions.length === 6)).toBe(true)
    expect(validateCourse(course)).toEqual([])
  })

  it('offers SELECT as its own clause token in every lesson', () => {
    const tokens = course.chapters.flatMap((chapter) => chapter.questions.flatMap((question) => question.tokens))
    expect(tokens.filter((token) => /\bSELECT\b/i.test(token.label)).every((token) => token.startsClause === 'select')).toBe(true)
  })

  it('rejects unclosed subqueries and WITH definitions without a main query', () => {
    const invalid = cloneCourse()
    const totals = invalid.chapters.flatMap((chapter) => chapter.questions).find((question) => question.id === 'subquery-9')!
    const derived = totals.acceptedAnswers[0].filter((clause) => clause.kind !== 'subqueryEnd')
    const cte = totals.acceptedAnswers[2]
    totals.acceptedAnswers = [derived, cte.slice(0, cte.findIndex((clause) => clause.kind === 'subqueryEnd') + 1)]

    expect(validateCourse(invalid).filter((error) => /clause order.*subquery-9/i.test(error))).toHaveLength(2)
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

  it('rejects an empty accepted answer pattern with the question ID', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers = [[]]

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/empty.*answer pattern/i)
  })

  it('rejects clauses with no tokens and names the clause kind', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers = [[{ kind: 'select', tokenIds: [] }]]

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/select.*no tokens/i)
  })

  it('rejects a clause whose first token starts another clause kind', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers = [[{ kind: 'select', tokenIds: ['from-keyword', 'employees-table'] }]]

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/select.*startsClause/i)
  })

  it('rejects a later token that starts a nested clause', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers = [[{ kind: 'select', tokenIds: ['select-keyword', 'from-keyword'] }]]

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/nested clause starter/i)
  })

  it('rejects clause patterns ordered against SQL teaching order', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers = [[
      { kind: 'where', tokenIds: ['where-keyword', 'salary-field', 'greater-than', 'salary-8000'] },
      { kind: 'from', tokenIds: ['from-keyword', 'employees-table'] },
    ]]

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/clause order/i)
  })

  it('rejects distractor tokens included in accepted answers', () => {
    const invalid = cloneCourse()
    invalid.chapters[0].questions[0].acceptedAnswers[0][0].tokenIds = ['select-keyword', 'less-than']

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('filter-1')
    expect(errors).toMatch(/distractor/i)
  })

  it('rejects duplicate slot IDs within a semantic token', () => {
    const invalid = cloneCourse()
    const countToken = invalid.chapters[1].questions[0].tokens.find((token) => token.id === 'count-slot')
    countToken?.slots?.push({ id: 'count-target', accepts: ['operator'] })

    const errors = validateCourse(invalid).join('\n')
    expect(errors).toContain('group-1')
    expect(errors).toContain('count-slot')
    expect(errors).toContain('count-target')
  })

  it('exports a deeply frozen production course graph', () => {
    expect(Object.isFrozen(course)).toBe(true)
    expect(Object.isFrozen(course.chapters)).toBe(true)
    expect(Object.isFrozen(course.chapters[0])).toBe(true)
    expect(Object.isFrozen(course.chapters[0].questions[0])).toBe(true)
    expect(Object.isFrozen(course.chapters[0].questions[0].tokens)).toBe(true)
    expect(Object.isFrozen(course.chapters[0].questions[0].tokens[0])).toBe(true)
    expect(Object.isFrozen(course.chapters[1].questions[0].acceptedAnswers)).toBe(true)
    expect(Object.isFrozen(course.chapters[1].questions[0].acceptedAnswers[0][0])).toBe(true)
    expect(Object.isFrozen(course.chapters[1].questions[0].tokens[2].slots)).toBe(true)
    expect(Object.isFrozen(course.chapters[1].questions[0].explanations)).toBe(true)
    expect(Object.isFrozen(course.chapters[0].questions[0].schema[0].sampleRows[0])).toBe(true)
    expect(() => course.chapters[0].questions[0].tokens.push({ id: 'mutate', label: 'mutate', kind: 'field' })).toThrow(TypeError)
  })
})
