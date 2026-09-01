import { describe, expect, it } from 'vitest'
import { addToken, emptyAnswer, fillSemanticSlot, groupForDisplay, movePlacement, removePlacement } from './composer'
import type { SqlTokenDefinition } from '../course'

const token = (id: string, overrides: Partial<SqlTokenDefinition> = {}): SqlTokenDefinition => ({
  id,
  label: id,
  kind: 'keyword',
  ...overrides,
})

describe('ordered SQL token composer', () => {
  it('appends tokens in the exact click order, including FROM before SELECT', () => {
    const from = token('from', { startsClause: 'from' })
    const select = token('select', { startsClause: 'select' })
    const answer = addToken(addToken(emptyAnswer(), from), select)

    expect(answer.placements.map((placement) => placement.token.id)).toEqual(['from', 'select'])
  })

  it('assigns independent placement IDs to duplicate source token placements', () => {
    const field = token('employee-name', { kind: 'field' })
    const answer = addToken(addToken(emptyAnswer(), field), field)

    expect(answer.placements.map((placement) => placement.token.id)).toEqual(['employee-name', 'employee-name'])
    expect(answer.placements[0].id).not.toBe(answer.placements[1].id)
  })

  it('removes only the placement selected by placement ID', () => {
    const field = token('employee-name', { kind: 'field' })
    const answer = addToken(addToken(emptyAnswer(), field), field)
    const afterRemoval = removePlacement(answer, answer.placements[0].id)

    expect(afterRemoval.placements).toHaveLength(1)
    expect(afterRemoval.placements[0].id).toBe(answer.placements[1].id)
  })

  it('moves a placement one step in either direction and leaves boundary moves unchanged', () => {
    const first = token('select', { startsClause: 'select' })
    const second = token('name', { kind: 'field' })
    const third = token('from', { startsClause: 'from' })
    const answer = [first, second, third].reduce(addToken, emptyAnswer())

    const movedRight = movePlacement(answer, answer.placements[0].id, 1)
    const movedLeft = movePlacement(movedRight, movedRight.placements[2].id, -1)
    const atStart = movePlacement(answer, answer.placements[0].id, -1)
    const atEnd = movePlacement(answer, answer.placements[2].id, 1)

    expect(movedRight.placements.map((placement) => placement.token.id)).toEqual(['name', 'select', 'from'])
    expect(movedLeft.placements.map((placement) => placement.token.id)).toEqual(['name', 'from', 'select'])
    expect(atStart.placements).toEqual(answer.placements)
    expect(atEnd.placements).toEqual(answer.placements)
  })

  it('fills a semantic slot with a compatible token kind', () => {
    const count = token('count', {
      kind: 'semantic',
      slots: [{ id: 'target', accepts: ['field'] }],
    })
    const field = token('employee-id', { kind: 'field' })
    const answer = addToken(emptyAnswer(), count)
    const result = fillSemanticSlot(answer, answer.placements[0].id, 'target', field)

    expect(result).toEqual({
      accepted: true,
      answer: {
        ...answer,
        semanticSlots: [{
          semanticPlacementId: answer.placements[0].id,
          slot: count.slots?.[0],
          value: field,
        }],
      },
    })
  })

  it('rejects an incompatible semantic slot value without mutating the answer', () => {
    const count = token('count', {
      kind: 'semantic',
      slots: [{ id: 'target', accepts: ['field'] }],
    })
    const operator = token('greater-than', { kind: 'operator' })
    const answer = addToken(emptyAnswer(), count)
    const result = fillSemanticSlot(answer, answer.placements[0].id, 'target', operator)

    expect(result).toEqual({
      accepted: false,
      answer,
      reason: 'incompatible-token-kind',
      allowedKinds: ['field'],
    })
    expect(answer.semanticSlots[0].value).toBeNull()
  })

  it('groups display clauses without changing flattened placement order', () => {
    const prefix = token('prefix', { kind: 'field' })
    const from = token('from', { startsClause: 'from' })
    const table = token('employees', { kind: 'field' })
    const select = token('select', { startsClause: 'select' })
    const field = token('employee-name', { kind: 'field' })
    const answer = [prefix, from, table, select, field].reduce(addToken, emptyAnswer())
    const groups = groupForDisplay(answer)

    expect(groups.map((group) => group.kind)).toEqual(['ungrouped', 'from', 'select'])
    expect(groups.flatMap((group) => group.placements).map((placement) => placement.id)).toEqual(
      answer.placements.map((placement) => placement.id),
    )
  })
})
