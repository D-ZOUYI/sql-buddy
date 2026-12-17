import { describe, expect, it } from 'vitest'
import { addToken, addTokenToClause, emptyAnswer, fillSemanticSlot, groupForDisplay, removePlacement, reorderPlacement } from './composer'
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

  it('inserts at the end of the chosen clause even when its keyword is repeated', () => {
    const join = token('join', { startsClause: 'join' })
    const orders = token('orders', { kind: 'field' })
    const payments = token('payments', { kind: 'field' })
    const where = token('where', { startsClause: 'where' })
    const condition = token('condition', { kind: 'operator' })
    const answer = [join, orders, join, payments, where].reduce(addToken, emptyAnswer())
    const selected = answer.placements[2]
    const next = addTokenToClause(answer, condition, selected.id)

    expect(groupForDisplay(next).map(({ placements }) => placements.map(({ token: placed }) => placed.id))).toEqual([
      ['join', 'orders'], ['join', 'payments', 'condition'], ['where'],
    ])
    expect(next.placements[4].id).toBe('placement-6')
    expect(addTokenToClause(next, where, selected.id).placements.at(-1)?.token.id).toBe('where')
    expect(addTokenToClause(next, condition, 'removed').placements.at(-1)?.token.id).toBe('condition')
  })

  it('assigns independent placement IDs to duplicate source token placements', () => {
    const field = token('employee-name', { kind: 'field' })
    const answer = addToken(addToken(emptyAnswer(), field), field)

    expect(answer.placements.map((placement) => placement.token.id)).toEqual(['employee-name', 'employee-name'])
    expect(answer.placements[0].id).not.toBe(answer.placements[1].id)
  })

  it('allocates an unused placement ID when a hydrated answer has a stale counter', () => {
    const field = token('employee-name', { kind: 'field' })
    const hydrated = {
      ...emptyAnswer(),
      placements: [{ id: 'placement-1', token: field }],
      nextPlacementId: 1,
    }
    const answer = addToken(hydrated, field)
    const afterRemoval = removePlacement(answer, 'placement-1')

    expect(answer.placements.map((placement) => placement.id)).toEqual(['placement-1', 'placement-2'])
    expect(answer.nextPlacementId).toBe(3)
    expect(afterRemoval.placements.map((placement) => placement.id)).toEqual(['placement-2'])
  })

  it('removes only the placement selected by placement ID', () => {
    const field = token('employee-name', { kind: 'field' })
    const answer = addToken(addToken(emptyAnswer(), field), field)
    const afterRemoval = removePlacement(answer, answer.placements[0].id)

    expect(afterRemoval.placements).toHaveLength(1)
    expect(afterRemoval.placements[0].id).toBe(answer.placements[1].id)
  })

  it('reorders a placement before another placement or appends it to the end', () => {
    const first = token('select', { startsClause: 'select' })
    const second = token('name', { kind: 'field' })
    const third = token('from', { startsClause: 'from' })
    const answer = [first, second, third].reduce(addToken, emptyAnswer())
    const [select, name, from] = answer.placements

    const movedNameFirst = reorderPlacement(answer, name.id, select.id)
    const movedFromFirst = reorderPlacement(answer, from.id, select.id)
    const movedSelectLast = reorderPlacement(answer, select.id, null)
    const alreadyFirst = reorderPlacement(answer, select.id, name.id)
    const unknownPlacement = reorderPlacement(answer, 'missing', select.id)
    const unknownTarget = reorderPlacement(answer, select.id, 'missing')

    expect(movedNameFirst.placements.map((placement) => placement.token.id)).toEqual(['name', 'select', 'from'])
    expect(movedFromFirst.placements.map((placement) => placement.token.id)).toEqual(['from', 'select', 'name'])
    expect(movedSelectLast.placements.map((placement) => placement.token.id)).toEqual(['name', 'from', 'select'])
    expect(alreadyFirst).toBe(answer)
    expect(unknownPlacement).toBe(answer)
    expect(unknownTarget).toBe(answer)
  })

  it('crosses clause groups when a placement is moved before an earlier clause starter', () => {
    const select = token('select', { startsClause: 'select' })
    const field = token('name', { kind: 'field' })
    const from = token('from', { startsClause: 'from' })
    const table = token('employees', { kind: 'field' })
    const answer = [select, field, from, table].reduce(addToken, emptyAnswer())
    const tablePlacement = answer.placements[3]
    const selectPlacement = answer.placements[0]

    const reordered = reorderPlacement(answer, tablePlacement.id, selectPlacement.id)

    expect(reordered.placements.map((placement) => placement.token.id)).toEqual(['employees', 'select', 'name', 'from'])
    expect(groupForDisplay(reordered).map((group) => group.kind)).toEqual(['ungrouped', 'select', 'from'])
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

  it('does not mutate inputs during successful add, move, fill, or removal operations', () => {
    const count = token('count', {
      kind: 'semantic',
      slots: [{ id: 'target', accepts: ['field'] }],
    })
    const field = token('employee-id', { kind: 'field' })
    const empty = emptyAnswer()
    const answer = addToken(empty, count)
    const answerWithField = addToken(answer, field)
    const beforeMove = structuredClone(answerWithField)
    const moved = reorderPlacement(answerWithField, answerWithField.placements[0].id, null)
    const beforeFill = structuredClone(moved)
    const filled = fillSemanticSlot(moved, moved.placements[1].id, 'target', field)
    if (!filled.accepted) throw new Error('expected compatible slot fill')
    const beforeRemoval = structuredClone(filled.answer)
    const removed = removePlacement(filled.answer, moved.placements[1].id)

    expect(empty).toEqual(emptyAnswer())
    expect(empty.placements).not.toBe(answer.placements)
    expect(answerWithField).toEqual(beforeMove)
    expect(moved).toEqual(beforeFill)
    expect(filled.answer).toEqual(beforeRemoval)
    expect(removed.placements).toEqual([{ id: 'placement-2', token: field }])
  })

  it('removes semantic slot state with its semantic placement without mutating the source answer', () => {
    const count = token('count', {
      kind: 'semantic',
      slots: [{ id: 'target', accepts: ['field'] }],
    })
    const answer = addToken(emptyAnswer(), count)
    const beforeRemoval = structuredClone(answer)
    const removed = removePlacement(answer, answer.placements[0].id)

    expect(answer).toEqual(beforeRemoval)
    expect(removed.semanticSlots).toEqual([])
  })

  it('rejects unknown semantic slots without mutating the answer', () => {
    const count = token('count', {
      kind: 'semantic',
      slots: [{ id: 'target', accepts: ['field'] }],
    })
    const answer = addToken(emptyAnswer(), count)
    const beforeFill = structuredClone(answer)
    const result = fillSemanticSlot(answer, answer.placements[0].id, 'missing', token('employee-id', { kind: 'field' }))

    expect(result).toEqual({ accepted: false, answer, reason: 'unknown-semantic-slot' })
    expect(answer).toEqual(beforeFill)
  })

  it('stores immutable snapshots of source tokens and their nested slots', () => {
    const count = token('count', {
      kind: 'semantic',
      slots: [{ id: 'target', accepts: ['field'] }],
    })
    const field = token('employee-id', { kind: 'field' })
    const answer = addToken(emptyAnswer(), count)
    count.label = 'changed source'
    count.slots?.[0].accepts.push('operator')
    const result = fillSemanticSlot(answer, answer.placements[0].id, 'target', field)
    if (!result.accepted) throw new Error('expected compatible slot fill')
    field.label = 'changed field source'

    expect(answer.placements[0].token.label).toBe('count')
    expect(answer.semanticSlots[0].slot.accepts).toEqual(['field'])
    expect(result.answer.semanticSlots[0].value?.label).toBe('employee-id')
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
