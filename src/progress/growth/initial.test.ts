import { describe, expect, it } from 'vitest'
import { createGrowthState } from './initial'
import { assertBalances } from './ledger'

describe('growth initialization', () => {
  it('gives a new learner one welcome freeze and no money', () => {
    const state = createGrowthState('2026-09-03')
    expect(state).toMatchObject({ legacyXp: 0, xp: 0, gems: 0, freezes: 1, streak: 0, cycleId: null })
    expect(Object.keys(state.ledger)).toEqual(['welcome:v2'])
    expect(state.activity).toEqual({})
    expect(state.settledThrough).toBe('2026-09-02')
    expect(() => assertBalances(state)).not.toThrow()
  })
  it.each(['2026-09-02', '2026-09-03'])('retains a live legacy streak last active %s', (date) => {
    const state = createGrowthState('2026-09-03', {
      xp: 45, streak: 7, lastLearningDate: date, provenLearnedDates: ['2026-08-30', date],
    })
    expect(state).toMatchObject({ legacyXp: 45, xp: 45, gems: 0, freezes: 1, streak: 7, cycleId: 'legacy:2026-09-03' })
    expect(state.activity['2026-08-30']).toEqual({ kind: 'learned', source: 'legacy' })
    expect(state.activity['2026-08-31']).toBeUndefined()
    expect(Object.keys(state.ledger)).toEqual(['welcome:v2'])
  })
  it('expires old streaks without spending the new welcome freeze on pre-upgrade absence', () => {
    const state = createGrowthState('2026-09-03', {
      xp: 15, streak: 20, lastLearningDate: '2026-08-01', provenLearnedDates: ['2026-08-01'],
    })
    expect(state).toMatchObject({ xp: 15, streak: 0, cycleId: null, freezes: 1, lastLearningDate: '2026-08-01' })
    expect(state.settledThrough).toBe('2026-09-02')
  })
  it('does not invent a placeholder learning date for a legacy state without evidence', () => {
    const state = createGrowthState('2026-09-03', {
      xp: 10, streak: 0, lastLearningDate: null, provenLearnedDates: [],
    })
    expect(state.activity).toEqual({})
    expect(state.xp).toBe(10)
  })
  it('rejects future legacy dates instead of rewriting them into today', () => {
    expect(() => createGrowthState('2026-09-03', {
      xp: 10, streak: 1, lastLearningDate: '2026-09-04', provenLearnedDates: ['2026-09-04'],
    })).toThrow('clock-backward')
  })
})
