import { describe, expect, it } from 'vitest'
import { createInitialProgress, finishChallenge, recordSubmission, submitProgress } from './rules'

describe('version two progress actions', () => {
  it('creates a version two profile with the welcome freeze', () => {
    expect(createInitialProgress('2026-09-04')).toMatchObject({
      version: 2, revision: 0, xp: 0, gems: 0, freezes: 1, streak: 0,
      activatedOn: '2026-09-04', lastObservedDate: '2026-09-04', settledThrough: '2026-09-03',
    })
  })

  it('returns one persisted reward receipt while retaining first-completion XP on the question', () => {
    const initial = createInitialProgress('2026-09-04')
    const result = submitProgress(initial, { questionId: 'filter-1', correct: true, localDate: '2026-09-04' })

    expect(result.accepted).toBe(true)
    if (!result.accepted) throw new Error('expected accepted action')
    expect(result.receipt).toMatchObject({ xp: 15, dailyGems: 10, milestoneGems: 0, streakAfter: 1 })
    expect(result.state).toMatchObject({ xp: 15, gems: 10, streak: 1 })
    expect(result.state.questions['filter-1']).toMatchObject({ completed: true, earnedXp: 15, attempts: 1 })
    expect(initial.xp).toBe(0)
  })

  it('records a wrong answer without issuing a reward receipt', () => {
    const initial = createInitialProgress('2026-09-04')
    const result = submitProgress(initial, { questionId: 'filter-1', correct: false, localDate: '2026-09-04' })

    expect(result).toMatchObject({ accepted: true, receipt: null })
    expect(result.state).toMatchObject({ xp: 0, gems: 0, streak: 0 })
    expect(result.state.questions['filter-1'].attempts).toBe(1)
    expect(result.state.mistakes['filter-1'].status).toBe('pending')
  })

  it('separates challenge first completion and review rewards', () => {
    let state = createInitialProgress('2026-09-04')
    for (const questionId of ['filter-1', 'filter-2', 'filter-3']) {
      state = recordSubmission(state, { questionId, correct: true, localDate: '2026-09-04' })
    }
    const first = finishChallenge(state, 'filtering', '2026-09-04')
    expect(first.accepted).toBe(true)
    if (!first.accepted) throw new Error('expected accepted challenge')
    expect(first.receipt).toMatchObject({ xp: 20, dailyGems: 0 })
    const review = finishChallenge(first.state, 'filtering', '2026-09-05')
    expect(review.accepted).toBe(true)
    if (!review.accepted) throw new Error('expected accepted challenge review')
    expect(review.receipt).toMatchObject({ xp: 5, dailyGems: 10, streakAfter: 2 })
  })

  it('rejects unknown and backwards actions without changing state', () => {
    const initial = createInitialProgress('2026-09-04')
    expect(submitProgress(initial, { questionId: 'unknown', correct: true, localDate: '2026-09-04' }))
      .toEqual({ accepted: false, state: initial, reason: 'invalid-action' })
    expect(submitProgress(initial, { questionId: 'filter-1', correct: true, localDate: '2026-09-03' }))
      .toEqual({ accepted: false, state: initial, reason: 'clock-backward' })
  })
})
