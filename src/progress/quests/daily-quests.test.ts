import { describe, expect, it } from 'vitest'
import { course } from '../../course'
import { isProgressStateV2, migrateProgress } from '../migrations'
import { completeChallenge, createInitialProgress, recordHint, recordSubmission } from '../rules'
import type { LedgerEntry } from '../growth/types'
import type { ProgressState } from '../types'
import { buildDailyQuests, claimDailyQuests, validDailyQuestClaims } from './daily-quests'

const today = '2026-10-08'
const yesterday = '2026-10-07'
const start = () => createInitialProgress(yesterday)
const correct = (state: ProgressState, id: string, date = today) => recordSubmission(state, { questionId: id, correct: true, localDate: date })
const wrong = (state: ProgressState, id: string, date = today) => recordSubmission(state, { questionId: id, correct: false, localDate: date })
const ready = () => correct(correct(start(), 'filter-1'), 'filter-2')
const forgedClaim = (state: ProgressState, date = today): ProgressState => ({
  ...state, gems: state.gems + 5,
  ledger: { ...state.ledger, [`quest:${date}`]: { key: `quest:${date}`, kind: 'quest', date, xp: 0, gems: 5, freezes: 0 } as LedgerEntry },
})

describe('daily quest rules', () => {
  it('offers a two-question goal plus a new-question fallback to a new learner', () => {
    const plan = buildDailyQuests(start(), today)
    expect(plan.reviewMode).toBe('new')
    expect(plan.tasks.map(({ count, target }) => [count, target])).toEqual([[0, 2], [0, 1]])
    expect(plan.tasks[0].recommended?.questionId).toBe('filter-1')
    expect(plan.ready).toBe(false)
    expect(plan.claimed).toBe(false)
    expect(plan.rewardGems).toBe(5)
  })

  it('counts two distinct confirmed correct ordinary questions without auto-claiming', () => {
    const state = ready()
    const plan = buildDailyQuests(state, today)
    expect(plan.tasks.map(({ count }) => count)).toEqual([2, 1])
    expect(plan.correctQuestionIds).toEqual(['filter-1', 'filter-2'])
    expect(plan.ready).toBe(true)
    expect(plan.claimed).toBe(false)
    expect(state.gems).toBe(10)
    expect(state.xp).toBe(30)
  })

  it('keeps the fallback unchanged after learning the first question on the same day', () => {
    const plan = buildDailyQuests(correct(start(), 'filter-1'), today)
    expect(plan.reviewMode).toBe('new')
    expect(plan.tasks[0].count).toBe(1)
    expect(plan.tasks[0].recommended?.questionId).toBe('filter-2')
    expect(plan.tasks[1].complete).toBe(true)
  })

  it('does not count wrong answers, hints or answer-view mistake records as successes', () => {
    const state = recordHint(wrong(start(), 'filter-1'), 'filter-3', today)
    expect(buildDailyQuests(state, today).tasks.map(({ count }) => count)).toEqual([0, 0])
    expect(claimDailyQuests(state, today)).toEqual({ state, reason: 'not-ready', gems: 0 })
  })

  it('counts a same-day correction once, not its attempts or repeat submissions', () => {
    const state = correct(correct(wrong(start(), 'filter-1'), 'filter-1'), 'filter-1')
    expect(buildDailyQuests(state, today).tasks[0].count).toBe(1)
    expect(buildDailyQuests(state, today).reviewMode).toBe('new')
  })

  it('requires a review when yesterday had a completion, even after two new successes', () => {
    const state = correct(correct(correct(start(), 'filter-1', yesterday), 'filter-2'), 'filter-3')
    const plan = buildDailyQuests(state, today)
    expect(plan.reviewMode).toBe('review')
    expect(plan.tasks.map(({ count }) => count)).toEqual([2, 0])
    expect(plan.tasks[1].recommended?.questionId).toBe('filter-1')
    expect(plan.ready).toBe(false)
    expect(buildDailyQuests(correct(state, 'filter-1'), today).ready).toBe(true)
  })

  it('allows one historical review to satisfy both goals alongside one new question', () => {
    const state = correct(correct(correct(start(), 'filter-1', yesterday), 'filter-1'), 'filter-2')
    const plan = buildDailyQuests(state, today)
    expect(plan.tasks.map(({ count }) => count)).toEqual([2, 1])
    expect(plan.ready).toBe(true)
  })

  it('counts an unfinished prior-day mistake as review when first completed today', () => {
    const before = wrong(start(), 'filter-3', yesterday)
    expect(buildDailyQuests(before, today).tasks[1].recommended?.questionId).toBe('filter-3')
    const state = correct(correct(before, 'filter-3'), 'filter-1')
    expect(state.mistakes['filter-3'].status).toBe('mastered')
    expect(buildDailyQuests(state, today).reviewMode).toBe('review')
    expect(buildDailyQuests(state, today).ready).toBe(true)
  })

  it('prioritizes due mistakes over older completed content', () => {
    const state = wrong(correct(start(), 'filter-1', yesterday), 'filter-3', yesterday)
    expect(buildDailyQuests(state, today).tasks[1].recommended?.questionId).toBe('filter-3')
  })

  it('clamps counters and never uses chapter challenges as the two ordinary questions', () => {
    let state = start()
    for (const q of course.chapters[0].questions) state = correct(state, q.id)
    state = completeChallenge(state, course.chapters[0].id, today)
    const plan = buildDailyQuests(state, today)
    expect(plan.tasks.map(({ count }) => count)).toEqual([2, 1])
    expect(plan.correctQuestionIds).toHaveLength(3)
    const withoutLessons = { ...state, ledger: Object.fromEntries(Object.entries(state.ledger).filter(([, entry]) => entry.subject?.kind !== 'lesson')) }
    expect(buildDailyQuests(withoutLessons, today).tasks.map(({ count }) => count)).toEqual([0, 0])
  })

  it('does not recommend or count unknown, locked or future-history questions', () => {
    const state = wrong(correct(start(), 'group-1', yesterday), 'missing', yesterday)
    expect(buildDailyQuests(state, today).reviewMode).toBe('new')
    const future = correct(start(), 'filter-1', '2026-10-09')
    expect(buildDailyQuests(future, today).correctQuestionIds).toEqual([])
    expect(buildDailyQuests(future, today).reviewMode).toBe('new')
  })

  it('keeps a new-user fallback stable when another chapter unlocks today', () => {
    let state = start()
    for (const q of course.chapters[0].questions) state = correct(state, q.id)
    state = completeChallenge(state, course.chapters[0].id, today)
    expect(buildDailyQuests(state, today).reviewMode).toBe('new')
    expect(buildDailyQuests(state, '2026-10-09').reviewMode).toBe('review')
  })

  it('awards exactly five gems once on manual claim without changing learning facts', () => {
    const before = ready()
    const saved = structuredClone(before)
    const result = claimDailyQuests(before, today)
    expect(result.reason).toBe('claimed')
    expect(result.gems).toBe(5)
    expect(result.state.gems).toBe(before.gems + 5)
    for (const key of ['xp', 'freezes', 'streak', 'questions', 'mistakes', 'activity', 'challenges', 'lastLearningDate'] as const) expect(result.state[key]).toEqual(before[key])
    expect(before).toEqual(saved)
    expect(buildDailyQuests(result.state, today).claimed).toBe(true)
    expect(claimDailyQuests(result.state, today)).toEqual({ state: result.state, reason: 'already-claimed', gems: 0 })
    expect(isProgressStateV2(result.state)).toBe(true)
    expect(migrateProgress(result.state, today)?.state).toBe(result.state)
  })

  it('resets goals next day and does not permit late or backward claims', () => {
    const state = claimDailyQuests(ready(), today).state
    const next = buildDailyQuests(state, '2026-10-09')
    expect(next.claimed).toBe(false)
    expect(next.tasks.map(({ count }) => count)).toEqual([0, 0])
    expect(next.reviewMode).toBe('review')
    expect(claimDailyQuests(state, yesterday)).toMatchObject({ state, reason: 'clock-backward', gems: 0 })
    expect(claimDailyQuests(state, '2026-10-09')).toMatchObject({ state, reason: 'not-ready', gems: 0 })
    expect(claimDailyQuests(state, 'not-a-date')).toMatchObject({ state, reason: 'invalid-date', gems: 0 })
  })

  it('does not backfill a qualifying reward after a later learning date has been observed', () => {
    const eligible = ready()
    expect(buildDailyQuests(eligible, today).ready).toBe(true)
    const current = correct(eligible, 'filter-3', '2026-10-09')
    const expired = claimDailyQuests(current, today)
    expect(expired).toMatchObject({ reason: 'clock-backward', gems: 0 })
    expect(expired.state).toBe(current)
  })

  it('supports legacy completed content as review without inventing daily successes', () => {
    const state = migrateProgress({ version: 0, completedQuestions: ['filter-1'] }, today)!.state
    expect(buildDailyQuests(state, today).reviewMode).toBe('review')
    expect(buildDailyQuests(state, today).correctQuestionIds).toEqual([])
    expect(buildDailyQuests(correct(correct(state, 'filter-1'), 'filter-2'), today).ready).toBe(true)
  })

  it('rejects task rewards without successful facts even when balances match', () => {
    const forged = forgedClaim(createInitialProgress(today))
    expect(validDailyQuestClaims(forged)).toBe(false)
    expect(isProgressStateV2(forged)).toBe(false)
    expect(validDailyQuestClaims(forgedClaim(correct(start(), 'filter-1')))).toBe(false)
    expect(validDailyQuestClaims(forgedClaim(ready(), '2026-10-09'))).toBe(false)
  })

  it('retains historical claim validity after later learning and mastery changes', () => {
    let state = claimDailyQuests(ready(), today).state
    state = correct(wrong(state, 'filter-1', '2026-10-09'), 'filter-1', '2026-10-10')
    expect(validDailyQuestClaims(state)).toBe(true)
    expect(isProgressStateV2(state)).toBe(true)
    const snapshot = structuredClone(state)
    buildDailyQuests(state, '2026-10-10')
    expect(state).toEqual(snapshot)
  })
})
