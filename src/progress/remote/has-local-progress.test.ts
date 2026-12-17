import { describe, expect, it } from 'vitest'
import { createInitialProgress, submitProgress } from '../rules'
import { hasMeaningfulLocalProgress } from './has-local-progress'

describe('hasMeaningfulLocalProgress', () => {
  it('does not treat the welcome freeze as meaningful learning', () => {
    expect(hasMeaningfulLocalProgress(createInitialProgress('2026-09-30'))).toBe(false)
  })

  it.each(['#/learn', '', '#/not-a-route', '#/auth', '#/admin', '#/exercise/not-a-chapter/not-a-question'])('does not treat non-learning route %s as meaningful', (lastRoute) => {
    expect(hasMeaningfulLocalProgress({ ...createInitialProgress('2026-09-30'), lastRoute })).toBe(false)
  })

  it.each(['#/stats', '#/practice', '#/mistakes', '#/exercise/filtering/filter-1', '#/challenge/filtering'])('recognizes known nondefault learning route %s', (lastRoute) => {
    expect(hasMeaningfulLocalProgress({ ...createInitialProgress('2026-09-30'), lastRoute })).toBe(true)
  })

  it.each([
    ['attempts', (state: ReturnType<typeof createInitialProgress>) => ({
      ...state, questions: { 'filter-1': { attempts: 1, completed: false, firstCompletedOn: null, earnedXp: 0, submissionsByDate: { '2026-09-30': 1 } } },
    })],
    ['completed challenge', (state: ReturnType<typeof createInitialProgress>) => ({
      ...state, challenges: { filtering: { completed: true, completedOn: '2026-09-30' } },
    })],
    ['mistake', (state: ReturnType<typeof createInitialProgress>) => ({
      ...state, mistakes: { 'filter-1': { status: 'pending', firstErrorOn: '2026-09-30', lastErrorOn: '2026-09-30', masteredOn: null } },
    })],
    ['xp', (state: ReturnType<typeof createInitialProgress>) => ({ ...state, xp: 5 })],
    ['gems', (state: ReturnType<typeof createInitialProgress>) => ({ ...state, gems: 1 })],
    ['activity', (state: ReturnType<typeof createInitialProgress>) => ({ ...state, activity: { '2026-09-30': { kind: 'learned', source: 'v2' } } })],
    ['route', (state: ReturnType<typeof createInitialProgress>) => ({ ...state, lastRoute: '#/stats' })],
  ])('recognizes %s', (_name, makeState) => {
    expect(hasMeaningfulLocalProgress(makeState(createInitialProgress('2026-09-30')))).toBe(true)
  })

  it('recognizes a completed question even when XP is zero in a loose snapshot', () => {
    const state = submitProgress(createInitialProgress('2026-09-30'), {
      questionId: 'filter-1', correct: true, localDate: '2026-09-30',
    }).state
    expect(hasMeaningfulLocalProgress({ ...state, xp: 0, legacyXp: 0 })).toBe(true)
  })
})
