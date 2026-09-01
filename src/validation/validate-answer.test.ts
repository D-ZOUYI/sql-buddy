import { describe, expect, it } from 'vitest'
import { course, type ClauseKind, type SqlQuestion, type SqlTokenDefinition } from '../course'
import { addToken, emptyAnswer, fillSemanticSlot } from '../composer/composer'
import type { SqlAnswer } from '../composer/types'
import { validateAnswer } from './validate-answer'

const question = (id: string): SqlQuestion => {
  const found = course.chapters.flatMap((chapter) => chapter.questions).find((item) => item.id === id)
  if (!found) throw new Error(`Missing test question ${id}`)
  return found
}

const token = (source: SqlQuestion, id: string): SqlTokenDefinition => {
  const found = source.tokens.find((item) => item.id === id)
  if (!found) throw new Error(`Missing test token ${id}`)
  return found
}

const answerForPattern = (source: SqlQuestion, patternIndex = 0): SqlAnswer => {
  let answer = emptyAnswer()
  for (const clause of source.acceptedAnswers[patternIndex]) {
    for (let index = 0; index < clause.tokenIds.length; index += 1) {
      const placed = token(source, clause.tokenIds[index])
      answer = addToken(answer, placed)
      if (placed.kind !== 'semantic') continue

      for (const slot of placed.slots ?? []) {
        const value = token(source, clause.tokenIds[++index])
        const filled = fillSemanticSlot(answer, answer.placements.at(-1)?.id ?? '', slot.id, value)
        if (!filled.accepted) throw new Error('Expected a compatible semantic slot value')
        answer = filled.answer
      }
    }
  }
  return answer
}

const withoutClause = (answer: SqlAnswer, kind: ClauseKind): SqlAnswer => {
  const first = answer.placements.findIndex((placement) => placement.token.startsClause === kind)
  if (first === -1) return answer
  const after = answer.placements.findIndex((placement, index) => index > first && placement.token.startsClause)
  const removedIds = new Set(answer.placements.slice(first, after === -1 ? undefined : after).map((placement) => placement.id))
  return {
    ...answer,
    placements: answer.placements.filter((placement) => !removedIds.has(placement.id)),
    semanticSlots: answer.semanticSlots.filter((slot) => !removedIds.has(slot.semanticPlacementId)),
  }
}

describe('validateAnswer', () => {
  it('accepts an exact production answer without changing its placement order', () => {
    const source = question('filter-1')
    const answer = answerForPattern(source)
    const before = structuredClone(answer)
    const questionBefore = structuredClone(source)

    const result = validateAnswer(answer, source)

    expect(result).toMatchObject({ correct: true, matchedPatternIndex: 0 })
    expect(result.clauses.map(({ kind, status }) => ({ kind, status }))).toEqual([
      { kind: 'select', status: 'correct' },
      { kind: 'from', status: 'correct' },
      { kind: 'where', status: 'correct' },
    ])
    expect(answer).toEqual(before)
    expect(source).toEqual(questionBefore)
    expect(answer.placements.map((placement) => placement.token.id)).toEqual(before.placements.map((placement) => placement.token.id))
  })

  it('accepts the configured alternate pattern', () => {
    const source = question('filter-3')

    const result = validateAnswer(answerForPattern(source, 1), source)

    expect(result.correct).toBe(true)
    expect(result.matchedPatternIndex).toBe(1)
  })

  it('reports an absent WHERE clause as missing', () => {
    const source = question('filter-1')

    const result = validateAnswer(withoutClause(answerForPattern(source), 'where'), source)

    expect(result.correct).toBe(false)
    expect(result.matchedPatternIndex).toBe(0)
    expect(result.clauses).toContainEqual(expect.objectContaining({ kind: 'where', status: 'missing' }))
    expect(result.clauses.find((clause) => clause.kind === 'where')?.message).toContain(source.explanations.where)
  })

  it('reports an unaccepted ORDER BY clause as extra', () => {
    const source = question('filter-1')
    const orderBy: SqlTokenDefinition = { id: 'unexpected-order-by', label: 'ORDER BY', kind: 'keyword', startsClause: 'orderBy' }
    const answer = addToken(answerForPattern(source), orderBy)

    const result = validateAnswer(answer, source)

    expect(result.correct).toBe(false)
    expect(result.clauses).toContainEqual(expect.objectContaining({ kind: 'orderBy', status: 'extra' }))
  })

  it('reports a wrong SELECT field as a token error', () => {
    const source = question('filter-1')
    const valid = answerForPattern(source)
    const replacement = token(source, 'department-id')
    const answer: SqlAnswer = {
      ...valid,
      placements: valid.placements.map((placement) => placement.token.id === 'employee-name' ? { ...placement, token: replacement } : placement),
    }

    const result = validateAnswer(answer, source)

    expect(result.clauses).toContainEqual(expect.objectContaining({ kind: 'select', status: 'token' }))
  })

  it('reports matching SELECT and FROM clauses placed in reverse order', () => {
    const source = question('filter-1')
    const valid = answerForPattern(source)
    const answer: SqlAnswer = { ...valid, placements: [...valid.placements.slice(2, 4), ...valid.placements.slice(0, 2), ...valid.placements.slice(4)] }
    const before = structuredClone(answer)

    const result = validateAnswer(answer, source)

    expect(result.clauses).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'select', status: 'order' }),
      expect.objectContaining({ kind: 'from', status: 'order' }),
    ]))
    expect(answer).toEqual(before)
  })

  it('treats an incomplete semantic slot as a token error', () => {
    const source = question('join-2')
    const complete = answerForPattern(source)
    const semanticPlacement = complete.placements.find((placement) => placement.token.id === 'count-employees-slot')
    if (!semanticPlacement) throw new Error('Missing semantic placement')
    const answer: SqlAnswer = {
      ...complete,
      semanticSlots: complete.semanticSlots.map((slot) => slot.semanticPlacementId === semanticPlacement.id ? { ...slot, value: null } : slot),
    }

    const result = validateAnswer(answer, source)

    expect(result.correct).toBe(false)
    expect(result.clauses).toContainEqual(expect.objectContaining({ kind: 'select', status: 'token' }))
  })

  it('keeps repeated JOIN clauses distinct when their placements are reversed', () => {
    const source = question('join-3')
    const valid = answerForPattern(source)
    const firstJoin = valid.placements.findIndex((placement) => placement.token.id === 'join-orders-keyword')
    const secondJoin = valid.placements.findIndex((placement) => placement.token.id === 'join-payments-keyword')
    const where = valid.placements.findIndex((placement) => placement.token.id === 'where-keyword')
    const answer: SqlAnswer = {
      ...valid,
      placements: [
        ...valid.placements.slice(0, firstJoin),
        ...valid.placements.slice(secondJoin, where),
        ...valid.placements.slice(firstJoin, secondJoin),
        ...valid.placements.slice(where),
      ],
    }

    const result = validateAnswer(answer, source)

    expect(result.clauses.filter((clause) => clause.kind === 'join').map((clause) => clause.status)).toEqual(['order', 'order'])
  })

  it('chooses the earliest pattern when equally incomplete answers tie', () => {
    const source = question('filter-3')

    const result = validateAnswer(withoutClause(answerForPattern(source), 'where'), source)

    expect(result.matchedPatternIndex).toBe(0)
  })

  it('treats tokens before the first clause starter as an extra of the first expected kind', () => {
    const source = question('filter-1')
    const answer = addToken(answerForPattern(source), token(source, 'employee-name'))
    const prefixed: SqlAnswer = { ...answer, placements: [answer.placements.at(-1)!, ...answer.placements.slice(0, -1)] }

    const result = validateAnswer(prefixed, source)

    expect(result.clauses).toContainEqual(expect.objectContaining({ kind: 'select', status: 'extra' }))
  })

  it('uses null only for a question without configured accepted patterns', () => {
    const source = question('filter-1')
    const noPatterns: SqlQuestion = { ...source, acceptedAnswers: [] }

    const result = validateAnswer(answerForPattern(source), noPatterns)

    expect(result).toMatchObject({ correct: false, matchedPatternIndex: null })
    expect(result.clauses.every((clause) => clause.status === 'extra')).toBe(true)
  })
})
