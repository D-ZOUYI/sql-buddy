import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { createGrowthState } from './initial'
import { assertBalances } from './ledger'
import { completeLearning } from './rewards'
import { settleStreak } from './streak'
import type { GrowthState } from './types'

const lesson = (state: GrowthState, date: string, firstCompletedOn: string | null, firstTry = true) =>
  completeLearning(state, { subject: { kind: 'lesson', id: 'filter-1' }, date, firstCompletedOn, firstTry })

describe('completion rewards', () => {
  it.each([[true, 15], [false, 10]] as const)('awards firstTry=%s exactly %s XP', (firstTry, xp) => {
    const before = createGrowthState('2026-09-01')
    const result = lesson(before, '2026-09-01', null, firstTry)
    expect(result.receipt).toEqual({
      xp, dailyGems: 10, milestoneGems: 0, streakBefore: 0, streakAfter: 1,
      newLearningDay: true, zeroXpReason: null,
    })
    expect(result.state).toMatchObject({ xp, gems: 10, streak: 1, freezes: 1 })
    expect(before.xp).toBe(0)
    expect(() => assertBalances(result.state)).not.toThrow()
  })
  it('does not stack same-day review or replay a first reward', () => {
    const first = lesson(createGrowthState('2026-09-01'), '2026-09-01', null).state
    const sameDay = lesson(first, '2026-09-01', '2026-09-01')
    expect(sameDay.receipt).toMatchObject({ xp: 0, dailyGems: 0, newLearningDay: false, zeroXpReason: 'first-completion-day' })
    expect(sameDay.state).toBe(first)
    const duplicate = lesson(first, '2026-09-01', null)
    expect(duplicate.receipt).toMatchObject({ xp: 0, dailyGems: 0, zeroXpReason: 'already-rewarded' })
    expect(duplicate.state.xp).toBe(15)
  })
  it('awards five XP on a later-day review even after an incorrect answer', () => {
    const first = lesson(createGrowthState('2026-09-01'), '2026-09-01', null).state
    const review = lesson(first, '2026-09-02', '2026-09-01', false)
    expect(review.receipt).toMatchObject({ xp: 5, dailyGems: 10, streakAfter: 2 })
    const repeated = lesson(review.state, '2026-09-02', '2026-09-01', false)
    expect(repeated.receipt).toMatchObject({ xp: 0, dailyGems: 0, zeroXpReason: 'already-rewarded' })
    expect(repeated.state.xp).toBe(20)
  })
  it('separates a chapter challenge from the source lesson and shares daily gems', () => {
    const first = lesson(createGrowthState('2026-09-01'), '2026-09-01', null).state
    const challenge = completeLearning(first, {
      subject: { kind: 'challenge', id: 'filtering' }, date: '2026-09-01', firstCompletedOn: null, firstTry: false,
    })
    expect(challenge.receipt).toMatchObject({ xp: 20, dailyGems: 0 })
    expect(challenge.state.xp).toBe(35)
    const reviewed = completeLearning(challenge.state, {
      subject: { kind: 'challenge', id: 'filtering' }, date: '2026-09-02', firstCompletedOn: '2026-09-01', firstTry: false,
    })
    expect(reviewed.receipt).toMatchObject({ xp: 5, dailyGems: 10 })
    const lessonReview = lesson(reviewed.state, '2026-09-02', '2026-09-01')
    expect(lessonReview.receipt).toMatchObject({ xp: 5, dailyGems: 0 })
    expect(lessonReview.state.xp).toBe(45)
  })
  it('gives milestones at 7 and 14 actual days once per cycle', () => {
    let state = createGrowthState('2026-09-01')
    for (let day = 0; day < 14; day += 1) {
      const result = lesson(state, addDays('2026-09-01', day), day === 0 ? null : '2026-09-01')
      expect(result.receipt.milestoneGems).toBe(day === 6 || day === 13 ? 20 : 0)
      state = result.state
    }
    expect(state).toMatchObject({ gems: 180, streak: 14, xp: 80 })
    expect(Object.values(state.ledger).filter((entry) => entry.kind === 'milestone')).toHaveLength(2)
    expect(lesson(state, '2026-09-14', '2026-09-01').receipt.milestoneGems).toBe(0)
  })
  it('does not let a frozen seventh-day count trigger another milestone', () => {
    let state = createGrowthState('2026-09-01')
    for (let day = 0; day < 7; day += 1) state = lesson(state, addDays('2026-09-01', day), day === 0 ? null : '2026-09-01').state
    const settled = settleStreak(state, '2026-09-09')
    expect(settled).toMatchObject({ streak: 7, gems: 90, freezes: 0 })
    expect(settled.activity['2026-09-08'].kind).toBe('frozen')
    const returned = lesson(settled, '2026-09-09', '2026-09-01')
    expect(returned.receipt).toMatchObject({ dailyGems: 10, milestoneGems: 0, streakAfter: 8 })
  })
  it('allows the next cycle to earn its own seven-day reward', () => {
    let state = createGrowthState('2026-09-01')
    for (let day = 0; day < 7; day += 1) state = lesson(state, addDays('2026-09-01', day), day === 0 ? null : '2026-09-01').state
    for (let day = 0; day < 7; day += 1) state = lesson(state, addDays('2026-09-11', day), '2026-09-01').state
    expect(state).toMatchObject({ streak: 7, cycleId: 'cycle:2026-09-11' })
    expect(state.ledger['milestone:cycle:2026-09-01:7'].gems).toBe(20)
    expect(state.ledger['milestone:cycle:2026-09-11:7'].gems).toBe(20)
  })
  it('does not repay historical XP or milestones but rewards a real post-upgrade completion today', () => {
    const legacy = createGrowthState('2026-09-03', {
      xp: 45, streak: 7, lastLearningDate: '2026-09-03', provenLearnedDates: ['2026-09-03'],
    })
    const result = lesson(legacy, '2026-09-03', '2026-09-03')
    expect(result.state).toMatchObject({ xp: 45, streak: 7, gems: 10 })
    expect(result.receipt).toMatchObject({ xp: 0, dailyGems: 10, milestoneGems: 0, newLearningDay: false })
    expect(lesson(result.state, '2026-09-03', '2026-09-03').receipt.dailyGems).toBe(0)
  })
  it('rejects inconsistent completion dates and a backwards clock without mutation', () => {
    const state = createGrowthState('2026-09-03')
    expect(() => lesson(state, '2026-09-03', '2026-09-04')).toThrow('invalid-completion-facts')
    expect(() => lesson(state, '2026-09-02', null)).toThrow('clock-backward')
    expect(state.xp).toBe(0)
  })
})
