import { describe, expect, it } from 'vitest'
import { createGrowthState } from './initial'
import { markLearningDay, settleStreak } from './streak'

describe('streak settlement', () => {
  it('does not consume a freeze for today or on a never-started streak', () => {
    const initial = createGrowthState('2026-09-01')
    expect(settleStreak(initial, '2026-09-01')).toBe(initial)
    const absent = settleStreak(initial, '2027-09-01')
    expect(absent).toMatchObject({ freezes: 1, streak: 0, settledThrough: '2027-08-31' })
    expect(absent.activity).toEqual({})
  })
  it('marks a real learning day once and does not mutate the input', () => {
    const initial = createGrowthState('2026-09-01')
    const first = markLearningDay(initial, '2026-09-01')
    expect(first.newLearningDay).toBe(true)
    expect(first.state).toMatchObject({ streak: 1, cycleId: 'cycle:2026-09-01' })
    expect(initial.activity).toEqual({})
    expect(markLearningDay(first.state, '2026-09-01')).toEqual({ state: first.state, newLearningDay: false })
  })
  it('freezes yesterday, preserves the count, and then increments for real learning', () => {
    const first = markLearningDay(createGrowthState('2026-09-01'), '2026-09-01').state
    const returned = settleStreak(first, '2026-09-03')
    expect(returned).toMatchObject({ streak: 1, freezes: 0, lastLearningDate: '2026-09-01' })
    expect(returned.activity['2026-09-02']).toEqual({ kind: 'frozen', source: 'v2' })
    expect(returned.ledger['freeze:2026-09-02'].freezes).toBe(-1)
    expect(settleStreak(returned, '2026-09-03')).toBe(returned)
    expect(markLearningDay(returned, '2026-09-03').state.streak).toBe(2)
  })
  it('breaks after the first unprotected missed day and starts a new cycle', () => {
    const first = markLearningDay(createGrowthState('2026-09-01'), '2026-09-01').state
    const returned = settleStreak(first, '2026-09-05')
    expect(returned).toMatchObject({ streak: 0, cycleId: null, freezes: 0 })
    expect(returned.activity['2026-09-02'].kind).toBe('frozen')
    expect(returned.activity['2026-09-03']).toBeUndefined()
    expect(markLearningDay(returned, '2026-09-05').state).toMatchObject({ streak: 1, cycleId: 'cycle:2026-09-05' })
  })
  it('retains unknown historical gaps and bounds long-absence records', () => {
    const first = markLearningDay(createGrowthState('2026-09-01'), '2026-09-01').state
    const returned = settleStreak(first, '2090-01-01')
    expect(Object.keys(returned.activity)).toHaveLength(2)
    expect(returned.settledThrough).toBe('2089-12-31')
    expect(returned.streak).toBe(0)
  })
  it('rejects dates before the observed date and requires settlement before learning', () => {
    const state = createGrowthState('2026-09-03')
    expect(() => settleStreak(state, '2026-09-02')).toThrow('clock-backward')
    expect(() => markLearningDay(state, '2026-09-04')).toThrow('unsettled-date')
    expect(state.freezes).toBe(1)
  })
})
