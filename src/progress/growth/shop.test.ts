import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { createGrowthState } from './initial'
import { assertBalances } from './ledger'
import { completeLearning } from './rewards'
import { purchaseFreeze } from './shop'
import { settleStreak } from './streak'

const fiveLearningDays = () => {
  let state = createGrowthState('2026-09-01')
  for (let day = 0; day < 5; day += 1) state = completeLearning(state, {
    subject: { kind: 'lesson', id: 'filter-1' }, date: addDays('2026-09-01', day),
    firstCompletedOn: day === 0 ? null : '2026-09-01', firstTry: true,
  }).state
  return state
}

describe('freeze exchange', () => {
  it('spends exactly 50 gems and adds one freeze without spending XP', () => {
    const state = fiveLearningDays()
    const result = purchaseFreeze(state, '2026-09-05', 'buy-1')
    expect(result.reason).toBe('purchased')
    expect(result.state).toMatchObject({ gems: 0, freezes: 2, xp: 35 })
    expect(state).toMatchObject({ gems: 50, freezes: 1 })
    expect(result.state.ledger['purchase:buy-1']).toMatchObject({ gems: -50, freezes: 1, xp: 0 })
    expect(() => assertBalances(result.state)).not.toThrow()
  })
  it('does not charge again for a retried action and explains a full inventory', () => {
    const state = purchaseFreeze(fiveLearningDays(), '2026-09-05', 'buy-1').state
    const duplicate = purchaseFreeze(state, '2026-09-05', 'buy-1')
    expect(duplicate).toEqual({ state, reason: 'already-processed' })
    const full = purchaseFreeze(state, '2026-09-05', 'buy-2')
    expect(full).toEqual({ state, reason: 'inventory-full' })
    expect(full.state.ledger['purchase:buy-2']).toBeUndefined()
  })
  it('rejects insufficient gems without a purchase entry', () => {
    const state = createGrowthState('2026-09-01')
    const result = purchaseFreeze(state, '2026-09-01', 'buy-1')
    expect(result).toEqual({ state, reason: 'insufficient-gems' })
    expect(Object.keys(result.state.ledger)).toEqual(['welcome:v2'])
  })
  it('settles ended days before purchase so new inventory cannot retroactively repair them', () => {
    const result = purchaseFreeze(fiveLearningDays(), '2026-09-08', 'late-buy')
    expect(result.reason).toBe('purchased')
    expect(result.state).toMatchObject({ streak: 0, gems: 0, freezes: 1 })
    expect(result.state.activity['2026-09-06'].kind).toBe('frozen')
    expect(result.state.activity['2026-09-07']).toBeUndefined()
    expect(result.state.ledger['freeze:2026-09-07']).toBeUndefined()
  })
  it('uses two pre-acquired freezes chronologically then breaks on a third missed day', () => {
    const stocked = purchaseFreeze(fiveLearningDays(), '2026-09-05', 'buy-1').state
    const two = settleStreak(stocked, '2026-09-08')
    expect(two).toMatchObject({ freezes: 0, streak: 5 })
    expect(two.activity['2026-09-06'].kind).toBe('frozen')
    expect(two.activity['2026-09-07'].kind).toBe('frozen')
    const three = settleStreak(two, '2026-09-09')
    expect(three.streak).toBe(0)
    expect(three.activity['2026-09-08']).toBeUndefined()
    expect(Object.values(three.ledger).filter((entry) => entry.kind === 'freeze')).toHaveLength(2)
  })
  it('rejects a backwards date or invalid action ID before spending', () => {
    const state = fiveLearningDays()
    expect(() => purchaseFreeze(state, '2026-09-04', 'buy-1')).toThrow('clock-backward')
    expect(() => purchaseFreeze(state, '2026-09-05', '')).toThrow('invalid-action-id')
    expect(state.gems).toBe(50)
  })
})
