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
  })

  it('does not reveal a production answer through missing-clause feedback', () => {
    const source = question('filter-1')

    const result = validateAnswer(emptyAnswer(), source)
    const feedback = result.clauses.map((clause) => clause.message).join(' ')

    expect(result.clauses.map(({ kind, status }) => ({ kind, status }))).toEqual([
      { kind: 'select', status: 'missing' },
      { kind: 'from', status: 'missing' },
      { kind: 'where', status: 'missing' },
    ])
    expect(feedback).toContain('SELECT')
    expect(feedback).toContain('FROM')
    expect(feedback).toContain('WHERE')
    expect(feedback).not.toMatch(/employee_name|employees|salary|8000/)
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

  it('limits configured explanations to one token error without reconstructing a production answer', () => {
    const source = question('filter-1')
    const valid = answerForPattern(source)
    const answer: SqlAnswer = {
      ...valid,
      placements: valid.placements.map((placement) => {
        if (placement.token.id === 'employee-name') return { ...placement, token: token(source, 'department-id') }
        if (placement.token.id === 'employees-table') return { ...placement, token: token(source, 'department-id') }
        if (placement.token.id === 'salary-field') return { ...placement, token: token(source, 'department-id') }
        return placement
      }),
    }

    const result = validateAnswer(answer, source)
    const tokenMessages = result.clauses.filter((clause) => clause.status === 'token').map((clause) => clause.message)
    const feedback = result.clauses.map((clause) => clause.message).join(' ')
    const explanationCount = Object.values(source.explanations)
      .filter((explanation): explanation is string => Boolean(explanation))
      .filter((explanation) => tokenMessages.some((message) => message.includes(explanation))).length

    expect(tokenMessages).toHaveLength(3)
    expect(explanationCount).toBeLessThanOrEqual(1)
    expect(feedback).not.toMatch(/employee_name|employees|salary|8000/)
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

  it('identifies repeated JOIN feedback by the actual answer group that produced it', () => {
    const source = question('join-3')
    const valid = answerForPattern(source)
    const firstJoin = valid.placements.findIndex((placement) => placement.token.id === 'join-orders-keyword')
    const secondJoin = valid.placements.findIndex((placement) => placement.token.id === 'join-payments-keyword')
    const where = valid.placements.findIndex((placement) => placement.token.id === 'where-keyword')
    const malformedOrders = valid.placements.slice(firstJoin, secondJoin).map((placement) => placement.token.id === 'join-orders-table'
      ? { ...placement, token: token(source, 'left-join-payments') }
      : placement)
    const answer: SqlAnswer = {
      ...valid,
      placements: [...valid.placements.slice(0, firstJoin), ...valid.placements.slice(secondJoin, where), ...malformedOrders, ...valid.placements.slice(where)],
    }

    const result = validateAnswer(answer, source)

    expect(result.clauses.filter((clause) => clause.kind === 'join')).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'correct', actualGroupIndex: 2 }),
      expect.objectContaining({ status: 'token', actualGroupIndex: 3 }),
    ]))
  })

  it('keeps an otherwise exact answer correct when tokens precede the first clause starter', () => {
    const source = question('filter-1')
    const answer = addToken(answerForPattern(source), token(source, 'employee-name'))
    const prefixed: SqlAnswer = { ...answer, placements: [answer.placements.at(-1)!, ...answer.placements.slice(0, -1)] }

    const result = validateAnswer(prefixed, source)

    expect(result).toMatchObject({ correct: false, matchedPatternIndex: 0 })
    expect(result.clauses.map(({ kind, status }) => ({ kind, status }))).toEqual([
      { kind: 'select', status: 'correct' },
      { kind: 'from', status: 'correct' },
      { kind: 'where', status: 'correct' },
      { kind: 'select', status: 'extra' },
    ])
  })

  it('does not turn correctly ordered clauses into order errors when an extra recognized clause appears between them', () => {
    const source = question('filter-1')
    const orderBy: SqlTokenDefinition = { id: 'unexpected-order-by', label: 'ORDER BY', kind: 'keyword', startsClause: 'orderBy' }
    const valid = answerForPattern(source)
    const answer: SqlAnswer = { ...valid, placements: [...valid.placements.slice(0, 2), { id: 'placement-extra', token: orderBy }, ...valid.placements.slice(2)] }

    const result = validateAnswer(answer, source)

    expect(result.clauses.map(({ kind, status }) => ({ kind, status }))).toEqual([
      { kind: 'select', status: 'correct' },
      { kind: 'from', status: 'correct' },
      { kind: 'where', status: 'correct' },
      { kind: 'orderBy', status: 'extra' },
    ])
  })

  it('chooses the earliest configured pattern when two different patterns have the same one-clause error count', () => {
    const select = (id: string): SqlTokenDefinition => ({ id, label: id, kind: 'keyword', startsClause: 'select' })
    const field = (id: string): SqlTokenDefinition => ({ id, label: id, kind: 'field' })
    const fixture: SqlQuestion = {
      id: 'explicit-tie', difficulty: 'easy', sourceReference: 'test', title: 'explicit tie', prompt: '', objective: '', schema: [],
      tokens: [select('select-keyword'), field('first-field'), field('second-field'), field('third-field')],
      acceptedAnswers: [
        [{ kind: 'select', tokenIds: ['select-keyword', 'first-field'] }],
        [{ kind: 'select', tokenIds: ['select-keyword', 'second-field'] }],
      ],
      hints: [], explanations: { select: 'SELECT 选择要显示的字段。' }, externalPracticeUrl: 'https://example.com',
    }
    const answer = [token(fixture, 'select-keyword'), token(fixture, 'third-field')].reduce(addToken, emptyAnswer())

    const result = validateAnswer(answer, fixture)

    expect(result.matchedPatternIndex).toBe(0)
    expect(result.clauses).toEqual([expect.objectContaining({ kind: 'select', status: 'token' })])
  })

  it('normalizes multi-slot semantic values in definition order even when slot storage is reordered', () => {
    const fixture: SqlQuestion = {
      id: 'multi-slot', difficulty: 'easy', sourceReference: 'test', title: 'multi slot', prompt: '', objective: '', schema: [],
      tokens: [
        { id: 'select-keyword', label: 'SELECT', kind: 'keyword', startsClause: 'select' },
        { id: 'between-slot', label: 'BETWEEN(□, □)', kind: 'semantic', slots: [{ id: 'field', accepts: ['field'] }, { id: 'value', accepts: ['literal'] }] },
        { id: 'price-field', label: 'price', kind: 'field' },
        { id: 'price-100', label: '100', kind: 'literal' },
      ],
      acceptedAnswers: [[{ kind: 'select', tokenIds: ['select-keyword', 'between-slot', 'price-field', 'price-100'] }]],
      hints: [], explanations: { select: 'SELECT 中的语义项需要依次填完。' }, externalPracticeUrl: 'https://example.com',
    }
    let answer = [token(fixture, 'select-keyword'), token(fixture, 'between-slot')].reduce(addToken, emptyAnswer())
    const semanticPlacementId = answer.placements.at(-1)?.id ?? ''
    const firstFill = fillSemanticSlot(answer, semanticPlacementId, 'field', token(fixture, 'price-field'))
    if (!firstFill.accepted) throw new Error('Expected compatible first slot')
    const secondFill = fillSemanticSlot(firstFill.answer, semanticPlacementId, 'value', token(fixture, 'price-100'))
    if (!secondFill.accepted) throw new Error('Expected compatible second slot')
    answer = secondFill.answer

    const reorderedSlots: SqlAnswer = { ...answer, semanticSlots: [...answer.semanticSlots].reverse() }
    const swappedValues: SqlAnswer = {
      ...reorderedSlots,
      semanticSlots: reorderedSlots.semanticSlots.map((slot) => ({
        ...slot,
        value: slot.slot.id === 'field' ? token(fixture, 'price-100') : token(fixture, 'price-field'),
      })),
    }

    expect(validateAnswer(reorderedSlots, fixture)).toMatchObject({ correct: true, matchedPatternIndex: 0 })
    expect(validateAnswer(swappedValues, fixture).clauses).toEqual([
      expect.objectContaining({ kind: 'select', status: 'token' }),
    ])
  })

  it('uses null only for a question without configured accepted patterns', () => {
    const source = question('filter-1')
    const noPatterns: SqlQuestion = { ...source, acceptedAnswers: [] }

    const result = validateAnswer(answerForPattern(source), noPatterns)

    expect(result).toMatchObject({ correct: false, matchedPatternIndex: null })
    expect(result.clauses.every((clause) => clause.status === 'extra')).toBe(true)
  })
})
